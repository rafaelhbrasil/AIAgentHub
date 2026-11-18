using AIAgentHub.Application.Providers;
using AIAgentHub.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace AgentHub.UnitTests.Web;

public sealed class DependencyInjectionTests
{
    [Fact]
    public async Task AddAgentHubServices_RegistersServices_AndConfiguresCookieRedirectEvents()
    {
        var services = new ServiceCollection();
        _ = services.AddLogging();
        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["AgentHub:CliExecution:Headless"] = "true"
            })
            .Build();
        _ = services.AddSingleton<IConfiguration>(config);

        _ = services.AddAgentHubServices(config);
        using var provider = services.BuildServiceProvider();

        Assert.NotNull(provider.GetService<IProviderManager>());
        Assert.NotNull(provider.GetService<AIAgentHub.Infrastructure.Executors.IProcessExecutor>());

        var cookieOpts = provider.GetRequiredService<IOptionsMonitor<CookieAuthenticationOptions>>()
            .Get(CookieAuthenticationDefaults.AuthenticationScheme);
        Assert.NotNull(cookieOpts.Events.OnRedirectToLogin);

        var scheme = new AuthenticationScheme(CookieAuthenticationDefaults.AuthenticationScheme, null, typeof(CookieAuthenticationHandler));
        var props = new AuthenticationProperties();

        // API request -> 401
        var apiCtx = new DefaultHttpContext();
        apiCtx.Request.Path = "/api/v1/workspaces";
        apiCtx.Request.Headers.Accept = "text/html";
        await cookieOpts.Events.OnRedirectToLogin(new RedirectContext<CookieAuthenticationOptions>(apiCtx, scheme, cookieOpts, props, "/login"));
        Assert.Equal(StatusCodes.Status401Unauthorized, apiCtx.Response.StatusCode);

        // Non-HTML request -> 401
        var jsonCtx = new DefaultHttpContext();
        jsonCtx.Request.Path = "/workspaces";
        jsonCtx.Request.Headers.Accept = "application/json";
        await cookieOpts.Events.OnRedirectToLogin(new RedirectContext<CookieAuthenticationOptions>(jsonCtx, scheme, cookieOpts, props, "/login"));
        Assert.Equal(StatusCodes.Status401Unauthorized, jsonCtx.Response.StatusCode);

        // Root HTML request -> redirects to /login
        var rootCtx = new DefaultHttpContext();
        rootCtx.Request.Path = "/";
        rootCtx.Request.Headers.Accept = "text/html";
        await cookieOpts.Events.OnRedirectToLogin(new RedirectContext<CookieAuthenticationOptions>(rootCtx, scheme, cookieOpts, props, "/login"));
        Assert.Equal("/login", rootCtx.Response.Headers.Location.ToString());

        // Nested HTML request -> redirects with returnUrl
        var nestedCtx = new DefaultHttpContext();
        nestedCtx.Request.Path = "/workspaces/123";
        nestedCtx.Request.QueryString = new QueryString("?tab=chat");
        nestedCtx.Request.Headers.Accept = "text/html";
        await cookieOpts.Events.OnRedirectToLogin(new RedirectContext<CookieAuthenticationOptions>(nestedCtx, scheme, cookieOpts, props, "/login"));
        Assert.Contains("returnUrl=%2Fworkspaces%2F123%3Ftab%3Dchat", nestedCtx.Response.Headers.Location.ToString());
    }
}
