param(
    [int]$Count = 20,
    [string]$Prefix = "XMAS26"
)

# 零依赖 Windows PowerShell 批量卡密与 SHA-256 哈希生成器
# 用法：powershell -ExecutionPolicy Bypass -File .\scripts\generate-codes.ps1 -Count 50 -Prefix XMAS26

$chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$sha = [System.Security.Cryptography.SHA256]::Create()

function New-RandomSegment([int]$len) {
    $bytes = New-Object byte[] $len
    $rng.GetBytes($bytes)
    $sb = New-Object System.Text.StringBuilder
    foreach ($b in $bytes) {
        [void]$sb.Append($chars[$b % $chars.Length])
    }
    return $sb.ToString()
}

$plainList = @()
$hashList = @()

for ($i = 0; $i -lt $Count; $i++) {
    $code = "$Prefix-$(New-RandomSegment 4)-$(New-RandomSegment 4)"
    $hashBytes = $sha.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($code.ToUpper()))
    $hash = ($hashBytes | ForEach-Object { $_.ToString("x2") }) -join ""
    $plainList += $code
    $hashList += $hash
}

Write-Host ""
Write-Host "================ 明文卡密（妥善保管，用于发货，切勿提交到仓库） ================" -ForegroundColor Yellow
$plainList | ForEach-Object { Write-Host $_ }

Write-Host ""
Write-Host "================ SHA-256 哈希数组（复制到 src/config/commerce.js） ================" -ForegroundColor Cyan
Write-Host "VALID_CODE_HASHES: ["
foreach ($h in $hashList) {
    Write-Host "  '$h',"
}
Write-Host "],"
Write-Host ""
