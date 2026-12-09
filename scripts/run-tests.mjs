import { spawnSync } from 'node:child_process';

/**
 * Runs verification test suites (frontend, backend unit, and backend integration tests)
 * prior to publishing a release or deployment bundle.
 * Excludes live CLI provider tests (`Category=LiveProvider`) unless `includeLive` is true.
 */
export function runAllTests(rootDir, actionLabel = 'operation', { includeLive = false } = {}) {
  console.log('\n🧪 Running test suites...');

  const integrationArgs = [
    'test',
    'tests/AgentHub.IntegrationTests/AgentHub.IntegrationTests.csproj',
    '-c',
    'Release',
    ...(includeLive ? [] : ['--filter', 'Category!=LiveProvider']),
  ];

  const steps = [
    {
      label: 'Frontend tests (vitest)',
      cmd: 'npm',
      args: ['test', '-w', 'aiagenthub-frontend'],
      shell: true,
    },
    {
      label: 'Backend unit tests (dotnet test)',
      cmd: 'dotnet',
      args: ['test', 'tests/AgentHub.UnitTests/AgentHub.UnitTests.csproj', '-c', 'Release'],
      shell: false,
    },
    {
      label: includeLive
        ? 'Integration tests (full + live providers, dotnet test)'
        : 'Integration tests (deterministic, dotnet test)',
      cmd: 'dotnet',
      args: integrationArgs,
      shell: false,
    },
  ];

  for (const step of steps) {
    console.log(`  ▶️ ${step.label}...`);
    const result = spawnSync(step.cmd, step.args, {
      stdio: 'inherit',
      cwd: rootDir,
      shell: step.shell,
    });
    if (result.status !== 0) {
      console.error(`❌ ${step.label} failed! Aborting ${actionLabel}.`);
      process.exit(result.status ?? 1);
    }
  }

  console.log('  ✅ All tests passed.');
}
