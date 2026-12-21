param([int]$Port = 8788)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path

$mime = @{
    '.html'  = 'text/html; charset=utf-8'
    '.htm'   = 'text/html; charset=utf-8'
    '.js'    = 'text/javascript; charset=utf-8'
    '.mjs'   = 'text/javascript; charset=utf-8'
    '.css'   = 'text/css; charset=utf-8'
    '.json'  = 'application/json; charset=utf-8'
    '.wasm'  = 'application/wasm'
    '.task'  = 'application/octet-stream'
    '.woff2' = 'font/woff2'
    '.woff'  = 'font/woff'
    '.png'   = 'image/png'
    '.jpg'   = 'image/jpeg'
    '.jpeg'  = 'image/jpeg'
    '.webp'  = 'image/webp'
    '.gif'   = 'image/gif'
    '.svg'   = 'image/svg+xml'
    '.ico'   = 'image/x-icon'
    '.mp3'   = 'audio/mpeg'
    '.m4a'   = 'audio/mp4'
    '.wav'   = 'audio/wav'
    '.ogg'   = 'audio/ogg'
    '.txt'   = 'text/plain; charset=utf-8'
}

$listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $Port)
$listener.Start()

Write-Host ""
Write-Host "  🎄 星光手势圣诞贺卡 - 本地服务已启动" -ForegroundColor Yellow
Write-Host "  访问地址: http://127.0.0.1:$Port/" -ForegroundColor Cyan
Write-Host "  提示: 关闭此窗口即可停止服务" -ForegroundColor DarkGray
Write-Host ""

function Send-Response($stream, $status, $contentType, [byte[]]$body, [bool]$isHead) {
    $head = "HTTP/1.1 $status`r`nContent-Type: $contentType`r`nContent-Length: $($body.Length)`r`nCache-Control: no-cache`r`nConnection: close`r`n`r`n"
    $hb = [System.Text.Encoding]::ASCII.GetBytes($head)
    $stream.Write($hb, 0, $hb.Length)
    if (-not $isHead -and $body.Length -gt 0) { $stream.Write($body, 0, $body.Length) }
    $stream.Flush()
}

while ($true) {
    $client = $listener.AcceptTcpClient()
    try {
        $stream = $client.GetStream()
        $stream.ReadTimeout = 5000
        $stream.WriteTimeout = 15000

        $reader = New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::ASCII, $false, 4096, $true)
        $requestLine = $reader.ReadLine()
        if ([string]::IsNullOrWhiteSpace($requestLine)) { $client.Close(); continue }
        while ($true) {
            $l = $reader.ReadLine()
            if ($null -eq $l -or $l -eq '') { break }
        }

        $parts = $requestLine.Split(' ')
        if ($parts.Length -lt 2) { $client.Close(); continue }
        $isHead = ($parts[0] -eq 'HEAD')

        $rawPath = [System.Uri]::UnescapeDataString($parts[1].Split('?')[0])
        if ($rawPath -eq '/' -or $rawPath -eq '') { $rawPath = '/index.html' }
        if ($rawPath.StartsWith('/')) { $rawPath = $rawPath.Substring(1) }

        $full = [System.IO.Path]::GetFullPath((Join-Path $root ($rawPath -replace '/', '\')))
        if ($full.StartsWith([System.IO.Path]::GetFullPath($root)) -and (Test-Path -LiteralPath $full -PathType Leaf)) {
            $bytes = [System.IO.File]::ReadAllBytes($full)
            $ext = [System.IO.Path]::GetExtension($full).ToLower()
            $ct = if ($mime.ContainsKey($ext)) { $mime[$ext] } else { 'application/octet-stream' }
            Send-Response $stream '200 OK' $ct $bytes $isHead
        } else {
            $msg = [System.Text.Encoding]::UTF8.GetBytes("404 Not Found: $rawPath")
            Send-Response $stream '404 Not Found' 'text/plain; charset=utf-8' $msg $isHead
        }
    } catch {
        # 忽略单次异常请求，保持服务运行
    } finally {
        try { $client.Close() } catch {}
    }
}
