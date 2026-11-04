using AIAgentHub.Infrastructure.Certificates;

namespace AgentHub.UnitTests.Infrastructure.Certificates;

public sealed class CertificateManagerTests
{
    [Fact]
    public void GetCertificatePath_ReturnsValidServerPfxPathInLocalCertsFolder()
    {
        // Arrange
        var manager = new CertificateManager();

        // Act
        var certPath = manager.GetCertificatePath();

        // Assert
        Assert.False(string.IsNullOrWhiteSpace(certPath));
        Assert.EndsWith("server.pfx", certPath, StringComparison.OrdinalIgnoreCase);
        Assert.True(Directory.Exists(Path.GetDirectoryName(certPath)));
    }

    [Fact]
    public void GetOrCreateSelfSignedCertificate_CreatesValidCertificateWithExpectedSubjectAndValidity()
    {
        // Arrange
        var manager = new CertificateManager();

        // Act
        using var cert = manager.GetOrCreateSelfSignedCertificate();

        // Assert
        Assert.NotNull(cert);
        Assert.Contains("CN=AIAgentHub Local Server", cert.Subject, StringComparison.OrdinalIgnoreCase);
        Assert.True(cert.HasPrivateKey);
        Assert.True(cert.NotAfter > DateTime.UtcNow);
    }

    [Fact]
    public void GetOrCreateSelfSignedCertificate_WhenCalledTwice_ReusesExistingCertificate()
    {
        // Arrange
        var manager = new CertificateManager();

        // Act
        using var cert1 = manager.GetOrCreateSelfSignedCertificate();
        using var cert2 = manager.GetOrCreateSelfSignedCertificate();

        // Assert
        Assert.NotNull(cert1);
        Assert.NotNull(cert2);
        Assert.Equal(cert1.Thumbprint, cert2.Thumbprint);
    }

    [Fact]
    public void GetOrCreateSelfSignedCertificate_WhenFileCorrupted_RecreatesCertificate()
    {
        // Arrange
        var manager = new CertificateManager();
        var certPath = manager.GetCertificatePath();

        // Corrupt file
        File.WriteAllBytes(certPath, [0x00, 0x01, 0x02, 0x03, 0xFF]);

        // Act
        using var cert = manager.GetOrCreateSelfSignedCertificate();

        // Assert
        Assert.NotNull(cert);
        Assert.Contains("CN=AIAgentHub Local Server", cert.Subject, StringComparison.OrdinalIgnoreCase);
        Assert.True(cert.HasPrivateKey);
    }
}
