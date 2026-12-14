# e숲 노트북 초기화 - 정리 작업 (작업 스케줄러가 SYSTEM 권한으로 실행)
#   Startup : 노트북 켤 때
#   Logoff  : 누군가 로그아웃할 때
#   Logon   : 누군가 로그인할 때 (관리자가 들어오면 남아 있는 교육용을 로그아웃)
#   Periodic: 5분마다 (운영 시간 밖인데 교육용이 아직 쓰고 있으면 로그아웃, 남은 기록 정리)

param([ValidateSet('Startup', 'Logoff', 'Logon', 'Periodic')][string]$Mode = 'Periodic')

. "$PSScriptRoot\Common.ps1"
$ErrorActionPreference = 'Continue'
$GuardFile = Join-Path $DataDir 'guard.txt'

$mutex = New-Object System.Threading.Mutex($false, 'Global\eSoopCleanup')
try { $got = $mutex.WaitOne(180000) } catch [System.Threading.AbandonedMutexException] { $got = $true }
if (-not $got) { exit }

function Get-EduSessionIds {
    return @(Get-Process -IncludeUserName -ErrorAction SilentlyContinue |
        Where-Object { $_.UserName -and ($_.UserName.Split('\')[-1] -eq $EduUser) -and $_.SessionId -gt 0 } |
        Select-Object -ExpandProperty SessionId -Unique)
}

function Get-OtherUserSessionIds {
    return @(Get-Process -Name explorer -IncludeUserName -ErrorAction SilentlyContinue |
        Where-Object { $_.UserName -and ($_.UserName.Split('\')[-1] -ne $EduUser) -and $_.SessionId -gt 0 } |
        Select-Object -ExpandProperty SessionId -Unique)
}

function Stop-EduSessions([string]$why) {
    foreach ($id in (Get-EduSessionIds)) {
        Write-Log "교육용 로그아웃 (세션 $id): $why"
        & "$env:WINDIR\System32\logoff.exe" $id
    }
    for ($i = 0; $i -lt 30 -and (Get-EduSessionIds).Count -gt 0; $i++) { Start-Sleep -Seconds 2 }
}

# 지워도 되는 폴더인지 (C 드라이브는 C:\Users\Public 안만)
function Test-SafeExtraFolder([string]$path) {
    try { $full = [IO.Path]::GetFullPath($path).TrimEnd('\') } catch { return $false }
    if ($full.Length -lt 3) { return $false }
    $sys = $env:SystemDrive.TrimEnd('\')
    if ($full.StartsWith($sys, [StringComparison]::OrdinalIgnoreCase)) {
        $pub = (Join-Path $sys 'Users\Public').TrimEnd('\')
        return $full.StartsWith($pub + '\', [StringComparison]::OrdinalIgnoreCase)
    }
    return $true
}

function Clear-FolderContents([string]$path) {
    if (-not (Test-Path -LiteralPath $path)) { return }
    Get-ChildItem -LiteralPath $path -Force -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -ne 'desktop.ini' } |
        ForEach-Object { Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction SilentlyContinue }
}

# 교육용 계정 기록을 통째로 지움. 지운 게 있으면 $true
function Invoke-EduCleanup($user) {
    $sid = $user.SID.Value
    $prof = Get-CimInstance -ClassName Win32_UserProfile -ErrorAction SilentlyContinue | Where-Object { $_.SID -eq $sid }
    $usersDir = Join-Path $env:SystemDrive 'Users'
    $folders = @(Get-ChildItem -LiteralPath $usersDir -Directory -Force -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -eq $EduUser -or $_.Name -like "$EduUser.*" })
    if (-not $prof -and $folders.Count -eq 0) { return $false }

    $s = Read-Settings
    Write-Log "정리 시작 ($Mode)"
    # 정리하는 동안 잠깐 로그인 못 하게 (몇 초)
    try { Disable-LocalUser -Name $EduUser -ErrorAction Stop } catch { }
    try {
        if ($prof) {
            for ($i = 0; $i -lt 45; $i++) {
                $p = Get-CimInstance -ClassName Win32_UserProfile -ErrorAction SilentlyContinue | Where-Object { $_.SID -eq $sid }
                if (-not $p -or -not $p.Loaded) { break }
                Start-Sleep -Seconds 2
            }
            $p = Get-CimInstance -ClassName Win32_UserProfile -ErrorAction SilentlyContinue | Where-Object { $_.SID -eq $sid }
            if ($p) {
                try { $p | Remove-CimInstance -ErrorAction Stop }
                catch { Write-Log "계정 기록 삭제 실패: $($_.Exception.Message)" }
            }
        }
        foreach ($f in @(Get-ChildItem -LiteralPath $usersDir -Directory -Force -ErrorAction SilentlyContinue |
                Where-Object { $_.Name -eq $EduUser -or $_.Name -like "$EduUser.*" })) {
            Remove-Item -LiteralPath $f.FullName -Recurse -Force -ErrorAction SilentlyContinue
            if (Test-Path -LiteralPath $f.FullName) { & cmd.exe /c rd /s /q "`"$($f.FullName)`"" 2>$null }
            if (Test-Path -LiteralPath $f.FullName) { Write-Log "폴더가 남음: $($f.FullName)" }
        }
        if ($s.CleanPublic) {
            foreach ($n in @('Downloads', 'Documents', 'Pictures', 'Music', 'Videos')) {
                Clear-FolderContents (Join-Path $usersDir "Public\$n")
            }
        }
        foreach ($x in $s.ExtraFolders) {
            if (Test-SafeExtraFolder $x) { Clear-FolderContents $x }
            else { Write-Log "추가정리폴더 건너뜀 (C 드라이브는 공용 폴더 안만 가능): $x" }
        }
        Remove-Allow '사용 끝나서'
        Remove-Item -LiteralPath $GuardFile -Force -ErrorAction SilentlyContinue
        Write-Log '정리 끝'
    } finally {
        try { Enable-LocalUser -Name $EduUser -ErrorAction Stop } catch { Write-Log "계정 다시 켜기 실패: $($_.Exception.Message)" }
    }
    return $true
}

try {
    $user = Get-LocalUser -Name $EduUser -ErrorAction SilentlyContinue
    if (-not $user) { exit }
    $s = Read-Settings
    $now = Get-Date

    # 지난 허용은 지움
    $allow = Read-Allow
    if ($allow -and $allow.End -le $now) { Remove-Allow '시간 지남' }

    switch ($Mode) {
        'Startup' {
            Remove-Item -LiteralPath $GuardFile -Force -ErrorAction SilentlyContinue
            # 혹시 꺼진 채로 남은 계정 다시 켜기
            if (-not $user.Enabled) { Enable-LocalUser -Name $EduUser -ErrorAction SilentlyContinue }
        }
        'Logoff' {
            # 교육용 프로그램들이 다 끝날 때까지 기다림 (최대 1분)
            Start-Sleep -Seconds 3
            for ($i = 0; $i -lt 30 -and (Get-EduSessionIds).Count -gt 0; $i++) { Start-Sleep -Seconds 2 }
        }
        'Logon' {
            # 관리자 등 다른 사람이 들어왔는데 교육용이 남아 있으면 로그아웃시키고 정리
            for ($i = 0; $i -lt 12; $i++) {
                if ((Get-OtherUserSessionIds).Count -gt 0) { break }
                Start-Sleep -Seconds 5
            }
            if ((Get-OtherUserSessionIds).Count -gt 0 -and (Get-EduSessionIds).Count -gt 0) {
                Stop-EduSessions '다른 계정이 로그인함'
            }
        }
        'Periodic' {
            # 운영 시간 밖인데 교육용이 아직 쓰고 있으면 (알림 프로그램이 꺼진 경우 등) 다음 확인 때 로그아웃
            if ((Get-EduSessionIds).Count -gt 0 -and -not (Get-CurrentInterval $s $now)) {
                if (Test-Path -LiteralPath $GuardFile) {
                    Stop-EduSessions '운영 시간 밖 (예비 확인)'
                } else {
                    Set-Content -LiteralPath $GuardFile -Value (Get-Date -Format s)
                }
            } else {
                Remove-Item -LiteralPath $GuardFile -Force -ErrorAction SilentlyContinue
            }
        }
    }

    if ((Get-EduSessionIds).Count -eq 0) {
        [void](Invoke-EduCleanup $user)
    }
} finally {
    $mutex.ReleaseMutex()
}
