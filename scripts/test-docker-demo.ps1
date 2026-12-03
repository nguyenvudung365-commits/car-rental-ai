# Smoke test for the local Docker demo. Creates one customer and reads only its Mailpit message.
$ErrorActionPreference = 'Stop'
$web = 'http://localhost:3000'
$inbox = 'http://localhost:8025/api/v1'
$email = "demo-$([guid]::NewGuid().ToString('N'))@example.test"
$password = "Demo!$([guid]::NewGuid().ToString('N'))"

function Post-Json($uri, $body) {
    Invoke-RestMethod -Method Post -Uri $uri -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes(($body | ConvertTo-Json)))
}

$null = Invoke-RestMethod "$web/api/health"
$health = Invoke-RestMethod 'http://localhost:5002/health'
if (-not $health.model_loaded) { throw 'AI pricing model is not loaded.' }
$quote = Post-Json 'http://localhost:5002/predict-price' @{ car_type=1; seats=5; car_age_years=2; base_price_per_day=600000; rental_days=3 }
if ($quote.predicted_price_per_day -le 0 -or $quote.model_used -eq 'rule_based_v1') { throw 'Model prediction failed.' }
$chat = Post-Json "$web/api/ai/chat" @{ Message='Tu van xe 7 cho' }
if ($chat.IsError -or $chat.Source -notin 'gemini','rule_based') { throw 'Chat service unavailable.' }

$pending = Post-Json "$web/api/auth/register" @{
    FullName='Docker Demo'; Email=$email; PhoneNumber=('09' + (Get-Random -Minimum 10000000 -Maximum 100000000)); Password=$password
}
if ($pending.Email -ne $email -or $pending.Token) { throw 'Expected pending registration.' }
$until = [DateTime]::UtcNow.AddSeconds(30)
do {
    $search = Invoke-RestMethod "$inbox/search?query=$([uri]::EscapeDataString("to:$email"))"
    $mail = $search.messages | Where-Object { $_.To.Address -contains $email } | Select-Object -First 1
    if (-not $mail) { Start-Sleep -Milliseconds 300 }
} until ($mail -or [DateTime]::UtcNow -gt $until)
if (-not $mail) { throw 'OTP message missing from Mailpit.' }
$message = Invoke-RestMethod "$inbox/message/$($mail.ID)"
$match = [regex]::Match($message.HTML, '<strong>([0-9]{6})</strong>')
if (-not $match.Success) { throw 'OTP code missing.' }
$session = Post-Json "$web/api/auth/verify-otp" @{ Email=$email; Code=$match.Groups[1].Value }
$profile = Invoke-RestMethod "$web/api/auth/me" -Headers @{ Authorization="Bearer $($session.Token)" }
if ($profile.Email -ne $email) { throw 'Verified user cannot access their profile.' }
Write-Output "OK: Docker frontend proxy, pricing ($($quote.model_used)), chat ($($chat.Source)), OTP inbox, verification and profile."
