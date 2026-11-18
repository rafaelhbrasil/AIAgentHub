@echo off
setlocal EnableExtensions

rem ============================================================================
rem  sonarscan.bat - SonarQube analysis pipeline
rem
rem  USAGE
rem    sonarscan.bat                      use sonar.local.bat / environment
rem    sonarscan.bat sqp_xxx              token from CLI
rem    sonarscan.bat MyProjectKey         project key from CLI
rem    sonarscan.bat sqp_xxx MyKey        both, any order
rem    sonarscan.bat --help               show this help
rem
rem  CONFIGURATION PRECEDENCE
rem    SONAR_TOKEN      CLI  > sonar.local.bat > environment
rem    PROJECT_KEY      CLI  > sonar.local.bat > environment (required, no default)
rem    SONAR_HOST            > sonar.local.bat > environment > default localhost:9000
rem    SONAR_START_DIR       > ENVIRONMENT ONLY (no default, no file, no CLI)
rem
rem  SONAR_START_DIR is read only when SonarQube is unreachable AND the host is
rem  local, i.e. only when StartSonar.bat has to be launched. Global setup:
rem      setx SONAR_START_DIR "D:\Code\tools\SonarQube\bin\windows-x86-64"
rem
rem  EXIT CODES
rem    0 success
rem    1 build / test / upload error
rem    2 no token or project key configured
rem    3 SonarQube unreachable or not startable
rem    4 token rejected or lacking permission
rem    5 quality gate failed
rem ============================================================================

rem [CHK-01] Help flags handled before any side effect
for %%a in (%*) do (
    if /i "%%~a"=="--help" goto :usage
    if /i "%%~a"=="-h" goto :usage
    if /i "%%~a"=="/?" goto :usage
)

rem --- Capture environment-provided values before anything can overwrite them ---
rem SONAR_START_DIR is intentionally captured here so that a local credentials
rem file can never inject or override it: environment only.
rem [CHK-02] Environment captured before local file (SONAR_START_DIR env-only)
set "ENV_SONAR_START_DIR=%SONAR_START_DIR%"
set "ENV_SONAR_TOKEN=%SONAR_TOKEN%"
set "TOKEN_SOURCE=none"
if defined ENV_SONAR_TOKEN set "TOKEN_SOURCE=environment variable"

rem --- Defaults (only when not already supplied by the environment) ---
if not defined SONAR_HOST set "SONAR_HOST=http://localhost:9000"

rem --- Local untracked credentials (optional) ---
rem On a fresh machine (file absent) the pipeline writes a ready-to-edit
rem template instead of failing with an unhelpful "no token" message.
rem [CHK-04] Bootstrap sonar.local.bat when missing
if not exist "%~dp0sonar.local.bat" call :bootstrap_local
if defined BOOTSTRAPPED goto :err_token_missing
if exist "%~dp0sonar.local.bat" call "%~dp0sonar.local.bat"
rem Keep the comparison OUTSIDE the block: inside it, %SONAR_TOKEN% expands at parse time.
if not "%SONAR_TOKEN%"=="%ENV_SONAR_TOKEN%" set "TOKEN_SOURCE=sonar.local.bat"

rem Re-assert environment-only value for SONAR_START_DIR
set "SONAR_START_DIR=%ENV_SONAR_START_DIR%"

rem [CHK-03] CLI overrides: prefixed token vs project key, any order
rem --- CLI overrides (token or key, any order) ---
if not "%~1"=="" (
    echo %~1 | findstr /i /c:"sqp_" /c:"squ_" >nul 2>&1
    if not errorlevel 1 (
        set "SONAR_TOKEN=%~1"
        set "TOKEN_SOURCE=command line argument"
    ) else (
        set "PROJECT_KEY=%~1"
    )
)
if not "%~2"=="" (
    echo %~2 | findstr /i /c:"sqp_" /c:"squ_" >nul 2>&1
    if not errorlevel 1 (
        set "SONAR_TOKEN=%~2"
        set "TOKEN_SOURCE=command line argument"
    ) else (
        set "PROJECT_KEY=%~2"
    )
)

cd /d "%~dp0"

rem [CHK-08] Version chain with fallback
rem --- Version: Directory.Build.props -> csproj -> package.json -> git tag -> 1.0.0 ---
set "APP_VERSION="
set "PROBE_FILE=%TEMP%\sonarscan_probe_version.txt"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$v=$null;try{if(Test-Path 'Directory.Build.props'){$x=[xml](Get-Content 'Directory.Build.props');$v=@($x.Project.PropertyGroup.BaseVersion)[0];if(-not $v){$v=@($x.Project.PropertyGroup.Version)[0]}};if(-not $v){$p=Get-ChildItem -Filter *.csproj -Recurse -Depth 2|Select-Object -First 1;if($p){$x=[xml](Get-Content $p.FullName);$v=@($x.Project.PropertyGroup.Version)[0]}};if(-not $v -and (Test-Path 'package.json')){$v=(Get-Content 'package.json'|ConvertFrom-Json).version};if(-not $v){$v=(git describe --tags --abbrev=0 2>$null)}}catch{};if($v){$v}else{''}" > "%PROBE_FILE%" 2>nul
if exist "%PROBE_FILE%" set /p APP_VERSION=<"%PROBE_FILE%"
if exist "%PROBE_FILE%" del "%PROBE_FILE%" >nul 2>&1
if "%APP_VERSION%"=="" set "APP_VERSION=1.0.0"

echo ========================================================
echo Starting SonarQube analysis for [%PROJECT_KEY%]
echo Host: %SONAR_HOST%
echo Version: %APP_VERSION%
echo ========================================================

rem ============================================================================
rem [0/5] Config preflight - no network, instant failure
rem ============================================================================
rem [CHK-06] Missing token aborts
if "%SONAR_TOKEN%"=="" goto :err_token_missing
rem [CHK-05] Example token counts as missing
if /i "%SONAR_TOKEN%"=="sqp_put_your_token_here" goto :err_token_missing
rem [CHK-07] Missing project key aborts
if "%PROJECT_KEY%"=="" goto :err_key_missing

rem ============================================================================
rem [1/5] Server availability
rem ============================================================================
echo.
rem [CHK-09] Server probe with hard 3s timeout
echo [1/5] Checking SonarQube server availability...
powershell -NoProfile -ExecutionPolicy Bypass -Command "try { $r = Invoke-RestMethod -Uri '%SONAR_HOST%/api/system/status' -TimeoutSec 3; if ($r.status -eq 'UP') { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>&1
if %ERRORLEVEL% equ 0 (
    echo [INFO] SonarQube API is UP and ready.
    goto :auth_check
)

echo [WARN] SonarQube is not running or not ready at %SONAR_HOST%.

rem [CHK-10] Local host heuristic
set "IS_LOCAL_HOST=0"
echo %SONAR_HOST% | findstr /i /c:"localhost" /c:"127.0.0.1" >nul 2>&1 && set "IS_LOCAL_HOST=1"
rem [CHK-13] Remote host is never autostarted
if "%IS_LOCAL_HOST%"=="0" goto :err_remote_down

rem [CHK-11] Lazy SONAR_START_DIR validation
rem Lazy check: SONAR_START_DIR is only validated here, when it is actually used.
if not defined SONAR_START_DIR goto :err_startdir_unset
if not exist "%SONAR_START_DIR%\StartSonar.bat" goto :err_startdir_invalid

echo [INFO] Starting local SonarQube server in a new window...
start "SonarQube Server" /d "%SONAR_START_DIR%" StartSonar.bat

echo [INFO] Waiting for SonarQube to become ready (this usually takes 30-60 seconds)...
set /a SQ_WAIT=0
set /a SQ_MAX_WAIT=120

rem [CHK-12] Autostart polling 3s/15s/120s
:sq_wait_loop
ping -n 4 127.0.0.1 >nul
set /a SQ_WAIT+=3

powershell -NoProfile -ExecutionPolicy Bypass -Command "try { $r = Invoke-RestMethod -Uri '%SONAR_HOST%/api/system/status' -TimeoutSec 3; if ($r.status -eq 'UP') { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>&1
if %ERRORLEVEL% equ 0 (
    echo.
    echo [INFO] SonarQube server is now UP and ready!
    goto :auth_check
)

set /a SQ_MOD=SQ_WAIT %% 15
if %SQ_MOD% equ 0 echo [INFO] Still waiting for SonarQube - %SQ_WAIT%s elapsed...

if %SQ_WAIT% geq %SQ_MAX_WAIT% goto :err_start_timeout
goto :sq_wait_loop

rem ============================================================================
rem [2/5] Token + project key verification
rem ============================================================================
:auth_check
echo.
rem [CHK-14] Token validated via authentication/validate
echo [2/5] Verifying token and project key...

set "PROBE_FILE=%TEMP%\sonarscan_probe_auth.txt"
set "TOKEN_STATE="
powershell -NoProfile -ExecutionPolicy Bypass -Command "$t='%SONAR_TOKEN%';$b=[Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes($t+':'));try{$r=Invoke-RestMethod -Uri '%SONAR_HOST%/api/authentication/validate' -Headers @{Authorization='Basic '+$b} -TimeoutSec 5; if($r.valid){'VALID'}else{'INVALID'}}catch{'INVALID'}" > "%PROBE_FILE%" 2>nul
if exist "%PROBE_FILE%" set /p TOKEN_STATE=<"%PROBE_FILE%"
if exist "%PROBE_FILE%" del "%PROBE_FILE%" >nul 2>&1

if "%TOKEN_STATE%"=="VALID" goto :key_check
goto :err_token_invalid

rem [CHK-15] Project key probe and permission mapping
:key_check
set "PROBE_FILE=%TEMP%\sonarscan_probe_key.txt"
set "KEY_RESULT="
powershell -NoProfile -ExecutionPolicy Bypass -Command "$h='%SONAR_HOST%';$t='%SONAR_TOKEN%';$b=[Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes($t+':'));$hd=@{Authorization='Basic '+$b};function P($k){try{Invoke-RestMethod -Uri "$h/api/qualitygates/project_status?projectKey=$k" -Headers $hd -TimeoutSec 5 | Out-Null; return 'OK'}catch{ if($_.Exception.Response){return [string][int]$_.Exception.Response.StatusCode}else{return 'ERR'} }};$c='%PROJECT_KEY%';$r=P $c;if($r -eq 'OK'){'OK:'+$c;exit};if($r -eq '401' -or $r -eq '403'){[string]$r;exit};$cands=@((Get-Item .).Name);$sln=Get-ChildItem -Include *.sln,*.slnx -Recurse -Depth 2 | Select-Object -First 1;if($sln){$cands+=[IO.Path]::GetFileNameWithoutExtension($sln.Name)};foreach($q in $cands){if($q -and $q -ne $c){$r2=P $q;if($r2 -eq 'OK'){'OK:'+$q;exit}}};'404'" > "%PROBE_FILE%" 2>nul
if exist "%PROBE_FILE%" set /p KEY_RESULT=<"%PROBE_FILE%"
if exist "%PROBE_FILE%" del "%PROBE_FILE%" >nul 2>&1

if "%KEY_RESULT%"=="" goto :key_unknown
if "%KEY_RESULT:~0,3%"=="OK:" goto :key_ok
if "%KEY_RESULT%"=="401" goto :err_no_permission
if "%KEY_RESULT%"=="403" goto :err_no_permission
goto :key_unknown

rem [CHK-17] Auto-heal key from dir/solution
:key_ok
set "HEALED_KEY=%KEY_RESULT:~3%"
if "%HEALED_KEY%"=="%PROJECT_KEY%" (
    echo [INFO] Project key '%PROJECT_KEY%' accepted.
    goto :phase_begin
)

echo [AUTO-HEAL] Project key '%PROJECT_KEY%' was rejected; server recognizes '%HEALED_KEY%'.
set "PROJECT_KEY=%HEALED_KEY%"
if exist "%~dp0sonar.local.bat" (
    powershell -NoProfile -ExecutionPolicy Bypass -Command "$p='%~dp0sonar.local.bat';$q=[char]34;$new='set '+$q+'PROJECT_KEY=%HEALED_KEY%'+$q;$c=@(Get-Content $p);if(($c -match 'PROJECT_KEY=').Count -gt 0){$c=$c -replace ('set\s+'+$q+'PROJECT_KEY=.*'+$q),$new}else{$c=@($new)+$c};Set-Content -Path $p -Value $c -Encoding ASCII" >nul 2>&1
    echo [AUTO-HEAL] Updated sonar.local.bat.
)
goto :phase_begin

rem [CHK-16] Unknown key warns and continues
:key_unknown
echo [WARN] Project key '%PROJECT_KEY%' is not registered on the server yet.
echo [WARN] The scanner may create it automatically. If the upload is rejected,
echo [WARN] create the project in SonarQube and grant 'Execute Analysis' to this token.
goto :phase_begin

rem ============================================================================
rem [3/5] Build
rem ============================================================================
:phase_begin
echo.
rem [CHK-18] Scanner begin properties (gate wait, reports, encoding)
echo [3/5] Initializing SonarScanner...
dotnet sonarscanner begin /k:"%PROJECT_KEY%" /v:"%APP_VERSION%" /d:sonar.host.url="%SONAR_HOST%" /d:sonar.token="%SONAR_TOKEN%" /d:sonar.qualitygate.wait=true /d:sonar.cs.opencover.reportsPaths="**/coverage.opencover.xml" /d:sonar.cs.vstest.reportsPaths="**/*.trx" /d:sonar.sourceEncoding="UTF-8" /d:sonar.exclusions="**/node_modules/**,**/coverage/**,**/publish/**,**/bin/**,**/obj/**,**/artifacts/**,**/TestResults/**,**/.playwright-mcp/**,**/wwwroot/assets/**,**/scripts/**,**/Migrations/**,**/*Generated*,**/*.Designer.cs,**/*.g.cs,**/*.g.i.cs" /d:sonar.coverage.exclusions="**/Migrations/**,**/obj/**,**/*Generated*,**/wwwroot/**,**/AIAgentHub.Web/Program.cs,**/tests/**,**/*.test.js,**/*.test.ts,**/*.test.tsx,**/coverage/**" /d:sonar.javascript.lcov.reportPaths="coverage/lcov.info,frontend/coverage/lcov.info,src/AIAgentHub.Web/frontend/coverage/lcov.info,src/AIAgentHub.Web/coverage/lcov.info"
if %ERRORLEVEL% NEQ 0 goto :err_begin

echo.
rem [CHK-19] Clean build: build-server shutdown + no-incremental
echo [4/5] Building solution (clean build for full analysis)...
dotnet build-server shutdown >nul 2>&1
dotnet build AIAgentHub.slnx --no-incremental -nr:false -c Release /p:DebugType=portable /p:DebugSymbols=true
if %ERRORLEVEL% NEQ 0 goto :err_build

echo.
rem [CHK-20] TestResults cleanup + coverlet collection
echo [5/5] Running tests and collecting code coverage...
echo [INFO] Running JavaScript unit tests...
call npm run test:js
if %ERRORLEVEL% NEQ 0 goto :err_js_test
if exist "TestResults" rmdir /s /q "TestResults"
for /d %%d in (tests\*) do if exist "%%d\TestResults" rmdir /s /q "%%d\TestResults"
dotnet test "%~dp0AIAgentHub.slnx" --no-build -c Release --filter "Category!=Integration" --settings "%~dp0coverlet.runsettings" --collect:"XPlat Code Coverage" --logger "trx"
if %ERRORLEVEL% NEQ 0 goto :err_test

echo.
echo Uploading analysis to SonarQube...
dotnet sonarscanner end /d:sonar.token="%SONAR_TOKEN%"
if %ERRORLEVEL% NEQ 0 goto :err_end

echo.
echo ========================================================
echo [SUCCESS] Quality Gate PASSED!
echo View report at: %SONAR_HOST%/dashboard?id=%PROJECT_KEY%
echo ========================================================
echo.
endlocal
exit /b 0

rem ============================================================================
rem [CHK-22] Exit-code contract and actionable messages
rem Error handlers - every message says what broke and how to fix it
rem ============================================================================
:err_token_missing
echo.
echo [ERROR] No usable SonarQube token found.
echo [ERROR]
echo [ERROR] Edit "%CD%\sonar.local.bat" and replace the example token:
echo [ERROR]     @echo off
echo [ERROR]     set "PROJECT_KEY=your_project_key"
echo [ERROR]     set "SONAR_TOKEN=sqp_your_token_here"
echo [ERROR]
echo [ERROR] Or pass it directly:
echo [ERROR]     sonarscan.bat sqp_your_token_here
echo [ERROR]
echo [ERROR] Tokens: SonarQube ^> My Account ^> Security ^> Generate Tokens
echo [ERROR]
echo [ERROR] Tip: the token must have 'Execute Analysis' permission on '%PROJECT_KEY%'.
echo [ERROR] Exit code 2.
endlocal
exit /b 2

:err_key_missing
echo.
echo [ERROR] No SonarQube project key configured.
echo [ERROR]
echo [ERROR] Add it to "%CD%\sonar.local.bat":
echo [ERROR]     set "PROJECT_KEY=your_project_key"
echo [ERROR]
echo [ERROR] Or pass it on the command line:
echo [ERROR]     sonarscan.bat your_project_key
echo [ERROR]
echo [ERROR] Or define PROJECT_KEY in the environment (CI pipelines).
echo [ERROR] Exit code 2.
endlocal
exit /b 2

:err_startdir_unset
echo.
echo [ERROR] SonarQube is not running at %SONAR_HOST%
echo [ERROR] and SONAR_START_DIR is not defined, so it cannot be auto-started.
echo [ERROR]
echo [ERROR] Set it once, globally, then reopen your terminal:
echo [ERROR]     setx SONAR_START_DIR "D:\Code\tools\SonarQube\bin\windows-x86-64"
echo [ERROR]
echo [ERROR] PowerShell:
echo [ERROR]     [Environment]::SetEnvironmentVariable('SONAR_START_DIR','D:\Code\tools\SonarQube\bin\windows-x86-64','User')
echo [ERROR]
echo [ERROR] Current session only (no reopen needed):
echo [ERROR]     set "SONAR_START_DIR=D:\Code\tools\SonarQube\bin\windows-x86-64"
echo [ERROR]
echo [ERROR] The folder must contain StartSonar.bat.
echo [ERROR] Or skip autostart: point SONAR_HOST at an already-running server.
echo [ERROR] Exit code 3.
endlocal
exit /b 3

:err_startdir_invalid
echo.
echo [ERROR] SONAR_START_DIR is set to:
echo [ERROR]     %SONAR_START_DIR%
echo [ERROR] but StartSonar.bat was not found there.
echo [ERROR]
echo [ERROR] Expected: %SONAR_START_DIR%\StartSonar.bat
echo [ERROR] A valid value looks like:
echo [ERROR]     D:\Code\tools\SonarQube\bin\windows-x86-64
echo [ERROR]
echo [ERROR] Fix it globally:
echo [ERROR]     setx SONAR_START_DIR "D:\Code\tools\SonarQube\bin\windows-x86-64"
echo [ERROR] Exit code 3.
endlocal
exit /b 3

:err_remote_down
echo.
echo [ERROR] Cannot reach remote SonarQube at %SONAR_HOST%
echo [ERROR] Remote instances cannot be auto-started.
echo [ERROR]
echo [ERROR] Check that the host is running and reachable, or override it:
echo [ERROR]     sonar.local.bat:  set "SONAR_HOST=http://your-server:9000"
echo [ERROR]     environment:      set "SONAR_HOST=http://your-server:9000"
echo [ERROR] Exit code 3.
endlocal
exit /b 3

:err_start_timeout
echo.
echo [ERROR] Timed out waiting for SonarQube to become ready after %SQ_MAX_WAIT% seconds.
echo [ERROR] Check the "SonarQube Server" console window for details.
echo [ERROR] Host: %SONAR_HOST%
echo [ERROR] Start dir: %SONAR_START_DIR%
echo [ERROR] Exit code 3.
endlocal
exit /b 3

:err_token_invalid
echo.
echo [ERROR] Token rejected by %SONAR_HOST%
echo [ERROR] Token source: %TOKEN_SOURCE%
if "%TOKEN_SOURCE%"=="sonar.local.bat" echo [ERROR] Fix: edit "%CD%\sonar.local.bat" and replace SONAR_TOKEN.
if "%TOKEN_SOURCE%"=="environment variable" echo [ERROR] Fix: update the SONAR_TOKEN environment variable.
if "%TOKEN_SOURCE%"=="command line argument" echo [ERROR] Fix: pass a valid token on the command line.
echo [ERROR]
echo [ERROR] Generate a new one: SonarQube ^> My Account ^> Security ^> Generate Tokens
echo [ERROR] Expired or revoked tokens produce this error.
echo [ERROR] Exit code 4.
endlocal
exit /b 4

:err_no_permission
echo.
echo [ERROR] Token is valid, but it lacks permission on project key '%PROJECT_KEY%'.
echo [ERROR] Server returned HTTP %KEY_RESULT%.
echo [ERROR]
echo [ERROR] Requirements: the token needs 'Execute Analysis' on this project.
echo [ERROR] In SonarQube: Project ^> Administration ^> Permissions ^> Execute Analysis
echo [ERROR] Exit code 4.
endlocal
exit /b 4

:err_js_test
echo.
echo [ERROR] npm run test:js failed with exit code %ERRORLEVEL%.
echo [ERROR] Fix the JavaScript tests, then re-run. Nothing was uploaded.
echo [ERROR] Exit code 1.
endlocal
exit /b 1

:err_begin
echo.
echo [ERROR] SonarScanner begin failed with exit code %ERRORLEVEL%.
echo [ERROR] Configuration reached the scanner, so this is usually a server-side
echo [ERROR] rejection or a scanner installation problem.
echo [ERROR] Verify manually: dotnet sonarscanner begin /k:"%PROJECT_KEY%" /d:sonar.host.url="%SONAR_HOST%"
echo [ERROR] Exit code 1.
endlocal
exit /b 1

:err_build
echo.
echo [ERROR] dotnet build failed with exit code %ERRORLEVEL%.
echo [ERROR] Reproduce: dotnet build AIAgentHub.slnx --no-incremental -nr:false -c Release   
echo [ERROR] Exit code 1.
endlocal
exit /b 1

:err_test
echo.
echo [ERROR] dotnet test failed with exit code %ERRORLEVEL%.
echo [ERROR] Reproduce: dotnet test AIAgentHub.slnx -c Release  
echo [ERROR] No coverage was uploaded; the previous analysis remains on the server.
echo [ERROR] Exit code 1.
endlocal
exit /b 1

rem [CHK-21] Gate re-probe after failed end
:err_end
set "SCAN_EXIT=%ERRORLEVEL%"
echo.
echo [ERROR] Analysis upload/finalize failed with exit code %SCAN_EXIT%.
echo [ERROR] Diagnosing whether the quality gate failed or the upload broke...

set "PROBE_FILE=%TEMP%\sonarscan_probe_gate.txt"
set "GATE_INFO="
powershell -NoProfile -ExecutionPolicy Bypass -Command "$h='%SONAR_HOST%';$t='%SONAR_TOKEN%';$b=[Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes($t+':'));$hd=@{Authorization='Basic '+$b};$u=$h+'/api/qualitygates/project_status?projectKey='+'%PROJECT_KEY%';try{$r=Invoke-RestMethod -Uri $u -Headers $hd -TimeoutSec 5;if($r.projectStatus.status -eq 'OK'){'GATEOK'}else{$s=@();foreach($q in $r.projectStatus.conditions){if($q.status -ne 'OK'){$s+=($q.metricKey+' actual '+$q.actualValue+' threshold '+$q.errorThreshold)}};'GATEFAIL:'+($s -join '; ')}}catch{'GATEUNKNOWN'}" > "%PROBE_FILE%" 2>nul
if exist "%PROBE_FILE%" set /p GATE_INFO=<"%PROBE_FILE%"
if exist "%PROBE_FILE%" del "%PROBE_FILE%" >nul 2>&1

if "%GATE_INFO:~0,9%"=="GATEFAIL:" goto :err_gate
if "%GATE_INFO%"=="GATEOK" goto :err_upload

:err_upload
echo [ERROR] The quality gate is not the cause; the upload itself failed.
echo [ERROR] Check the server log and that %SONAR_HOST% is still reachable.
echo [ERROR] Dashboard: %SONAR_HOST%/dashboard?id=%PROJECT_KEY%
echo [ERROR] Exit code 1.
endlocal
exit /b 1

:err_gate
echo.
echo [ERROR] Quality Gate FAILED.
echo [ERROR] %GATE_INFO:~9%
echo [ERROR] Details: %SONAR_HOST%/dashboard?id=%PROJECT_KEY%
echo [ERROR] Exit code 5.
endlocal
exit /b 5

:usage
echo.
echo sonarscan.bat - SonarQube analysis
echo.
echo USAGE
echo   sonarscan.bat                      use sonar.local.bat / environment
echo   sonarscan.bat sqp_xxx              token from command line
echo   sonarscan.bat MyProjectKey         project key from command line
echo   sonarscan.bat sqp_xxx MyKey        both, in either order
echo   sonarscan.bat --help               this text
echo.
echo CONFIGURATION PRECEDENCE
echo   SONAR_TOKEN      CLI ^> sonar.local.bat ^> environment
echo   PROJECT_KEY      CLI ^> sonar.local.bat ^> environment ^> (required, no default)
echo   SONAR_HOST            ^> sonar.local.bat ^> environment ^> http://localhost:9000
echo   SONAR_START_DIR       ^> ENVIRONMENT ONLY (no default, no file, no CLI)
echo.
echo sonar.local.bat (untracked, git-ignored) example:
echo   @echo off
echo   set "PROJECT_KEY=your_project_key"
echo   set "SONAR_TOKEN=sqp_your_token_here"
echo   rem optional:
echo   rem set "SONAR_HOST=http://localhost:9000"
echo.
echo SONAR_START_DIR is read only when SonarQube is down and the host is local:
echo   setx SONAR_START_DIR "D:\Code\tools\SonarQube\bin\windows-x86-64"
echo.
echo EXIT CODES
echo   0 success        1 build/test/upload error    2 no token
echo   3 unreachable    4 token or permission        5 quality gate failed
echo.
endlocal
exit /b 0

rem ============================================================================
rem Bootstrap - first run on a machine that has no sonar.local.bat
rem ============================================================================
:bootstrap_local
> "%~dp0sonar.local.bat" echo @echo off
>> "%~dp0sonar.local.bat" echo rem Local SonarQube credentials - git-ignored, never commit.
>> "%~dp0sonar.local.bat" echo set "PROJECT_KEY=%PROJECT_KEY%"
>> "%~dp0sonar.local.bat" echo set "SONAR_TOKEN=sqp_put_your_token_here"
echo.
echo [INFO] No sonar.local.bat found - created one with an example token.
echo [INFO] Set SONAR_TOKEN in "%~dp0sonar.local.bat" before running again.
echo.
set "BOOTSTRAPPED=1"
exit /b 0
