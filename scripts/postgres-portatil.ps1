# PostgreSQL 17 portátil para DESENVOLVIMENTO e TESTES locais (sem Docker, sem instalação).
# Uso:
#   powershell -ExecutionPolicy Bypass -File scripts\postgres-portatil.ps1 -Acao <inicializar|iniciar|parar|status> [-Perfil dev|teste]
#
# Dois clusters separados, porque papéis do PostgreSQL valem para o cluster inteiro e os testes
# redefinem as senhas dos papéis virtus_* a cada execução:
#   dev   -> 127.0.0.1:54317, dados em %LOCALAPPDATA%\virtusgov-tools\pgdata17       (usado pelo .env)
#   teste -> 127.0.0.1:54318, dados em %LOCALAPPDATA%\virtusgov-tools\pgdata17-teste (gera .env.test.local)
# Binários oficiais EDB 17.12 em %LOCALAPPDATA%\virtusgov-tools\pg17\pgsql. Autenticação scram-sha-256.
# Senhas de superusuário aleatórias, guardadas fora do repositório. Nunca use para dados reais.

param(
    [Parameter(Mandatory = $true)]
    [ValidateSet("inicializar", "iniciar", "parar", "status")]
    [string]$Acao,
    [ValidateSet("dev", "teste")]
    [string]$Perfil = "dev"
)

$ErrorActionPreference = "Stop"
$Base = Join-Path $env:LOCALAPPDATA "virtusgov-tools"
$Bin = Join-Path $Base "pg17\pgsql\bin"
$Raiz = Split-Path -Parent $PSScriptRoot

if ($Perfil -eq "dev") {
    $Dados = Join-Path $Base "pgdata17"
    $Porta = 54317
    $ArquivoSenha = Join-Path $Base "pg-superusuario.txt"
} else {
    $Dados = Join-Path $Base "pgdata17-teste"
    $Porta = 54318
    $ArquivoSenha = Join-Path $Base "pg-superusuario-teste.txt"
}
$Log = Join-Path $Base "postgres17-$Perfil.log"
$EnvTeste = Join-Path $Raiz ".env.test.local"

function Exigir-Binarios {
    if (-not (Test-Path (Join-Path $Bin "postgres.exe"))) {
        throw "Binários não encontrados em $Bin. Extraia postgresql-17.12-1-windows-x64-binaries.zip em $Base\pg17."
    }
}

function Gravar-EnvTeste {
    $senha = (Get-Content $ArquivoSenha -Raw).Trim()
    $linha = "TEST_DATABASE_URL=postgresql+psycopg://postgres:$senha@127.0.0.1:$Porta/postgres"
    [System.IO.File]::WriteAllText($EnvTeste, "# Gerado por scripts/postgres-portatil.ps1 (perfil teste) - NÃO versionar`n$linha`n")
    Write-Output "Arquivo $EnvTeste atualizado."
}

switch ($Acao) {
    "inicializar" {
        Exigir-Binarios
        if (Test-Path (Join-Path $Dados "PG_VERSION")) {
            Write-Output "Cluster '$Perfil' já inicializado em $Dados."
        } else {
            $bytes = New-Object byte[] 24
            [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
            $senha = -join ($bytes | ForEach-Object { $_.ToString("x2") })
            [System.IO.File]::WriteAllText($ArquivoSenha, $senha)
            & (Join-Path $Bin "initdb.exe") -D $Dados -U postgres "--pwfile=$ArquivoSenha" -A scram-sha-256 -E UTF8 --locale=C | Out-Null
            if ($LASTEXITCODE -ne 0) { throw "initdb falhou." }
            Add-Content -Path (Join-Path $Dados "postgresql.conf") -Encoding ascii -Value @(
                "",
                "# --- VirtusGov (perfil $Perfil, somente local) ---",
                "listen_addresses = '127.0.0.1'",
                "port = $Porta",
                "max_connections = 60",
                "shared_buffers = 128MB",
                "timezone = 'UTC'",
                "log_timezone = 'UTC'"
            )
            Write-Output "Cluster '$Perfil' inicializado em $Dados (porta $Porta)."
        }
        if ($Perfil -eq "teste") { Gravar-EnvTeste }
    }
    "iniciar" {
        Exigir-Binarios
        & (Join-Path $Bin "pg_ctl.exe") -D $Dados -l $Log -w -t 60 start
        if ($LASTEXITCODE -ne 0) { throw "Falha ao iniciar; veja $Log" }
    }
    "parar" {
        & (Join-Path $Bin "pg_ctl.exe") -D $Dados -m fast -w stop
    }
    "status" {
        & (Join-Path $Bin "pg_ctl.exe") -D $Dados status
    }
}
