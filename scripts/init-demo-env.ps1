$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$destination = Join-Path $repo '.env'
if (Test-Path -LiteralPath $destination) {
    Write-Output 'Existing .env preserved. Check OTP_HASH_KEY if upgrading an older setup.'
    return
}

$template = [IO.File]::ReadAllText((Join-Path $repo '.env.example'))
$generator = [Security.Cryptography.RandomNumberGenerator]::Create()
try {
    foreach ($name in 'JWT_KEY','OTP_HASH_KEY','DB_PASSWORD','MINIO_SECRET_KEY','SEED_ADMIN_PASSWORD','SEED_STAFF_PASSWORD') {
        $bytes = New-Object byte[] 32
        $generator.GetBytes($bytes)
        $secret = 'Aa1!' + [BitConverter]::ToString($bytes).Replace('-', '')
        $template = [regex]::Replace($template, "(?m)^${name}=[^\r\n]*", "${name}=$secret")
    }
    $stream = [IO.File]::Open($destination, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write)
    try {
        $data = [Text.Encoding]::UTF8.GetBytes($template)
        $stream.Write($data, 0, $data.Length)
    } finally { $stream.Dispose() }
} finally { $generator.Dispose() }
Write-Output 'Local demo credentials created in .env.'
