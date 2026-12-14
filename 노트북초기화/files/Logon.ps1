# e숲 노트북 초기화 - 교육용 계정 로그인 때 실행 (교육용 계정 권한)
# 1) 정리 안 된 기록이 남아 있으면 로그아웃
# 2) 운영 시간이 아니면 안내 후 로그아웃
# 3) 바탕화면 바로가기와 [사용 끝내기] 놓기, 안내 창 띄우기
# 4) 계속 지켜보다가 운영 시간 끝·오래 안 씀이면 알림 후 로그아웃

. "$PSScriptRoot\Common.ps1"
$ErrorActionPreference = 'Continue'

$mutex = New-Object System.Threading.Mutex($false, 'Local\eSoopLogon')
if (-not $mutex.WaitOne(0)) { exit }

Initialize-UI
Add-Type -Namespace 'ESoop' -Name 'Idle' -MemberDefinition @'
[StructLayout(LayoutKind.Sequential)] public struct LASTINPUTINFO { public uint cbSize; public uint dwTime; }
[DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LASTINPUTINFO p);
public static double Seconds() {
    LASTINPUTINFO l = new LASTINPUTINFO();
    l.cbSize = (uint)Marshal.SizeOf(l);
    if (!GetLastInputInfo(ref l)) return 0;
    return unchecked((uint)Environment.TickCount - l.dwTime) / 1000.0;
}
'@

function Invoke-Logoff([string]$why) {
    Write-Log "로그아웃: $why"
    & shutdown.exe /l /f
    Start-Sleep -Seconds 60
    exit
}

$notice = Read-Notice
$s = Read-Settings

# 1) 정리 안 된 기록 확인 (이 표시가 이미 있으면 지난번 정리가 안 된 것)
$markerDir = Join-Path $env:LOCALAPPDATA 'eSoop'
$marker = Join-Path $markerDir 'session.txt'
if (Test-Path -LiteralPath $marker) {
    [void](Show-BigDialog -Message $notice['정리 중'] -Buttons @('확인') -TimeoutSec 20)
    Invoke-Logoff '지난 기록이 정리되지 않아 다시 정리'
}
New-Item -ItemType Directory -Path $markerDir -Force | Out-Null
Set-Content -LiteralPath $marker -Value (Get-Date -Format s)

# 2) 운영 시간 확인
$now = Get-Date
$iv = Get-CurrentInterval $s $now
if (-not $iv) {
    $msg = Format-Notice $notice['운영 시간 아님'] @{ '운영시간' = (Get-WindowsText $s) }
    [void](Show-BigDialog -Message $msg -Buttons @('확인') -TimeoutSec 30)
    Invoke-Logoff '운영 시간 아님'
}

# 3) 바탕화면 바로가기
try {
    $desktop = [Environment]::GetFolderPath('Desktop')
    $wsh = New-Object -ComObject WScript.Shell
    $lnk = $wsh.CreateShortcut((Join-Path $desktop '사용 끝내기.lnk'))
    $lnk.TargetPath = "$env:WINDIR\System32\wscript.exe"
    $lnk.Arguments = "`"$ESoopDir\run.vbs`" EndSession.ps1"
    $lnk.IconLocation = "$env:WINDIR\System32\shell32.dll,27"
    $lnk.Description = '사용을 끝내고 처음 상태로 되돌려요'
    $lnk.Save()
    if (Test-Path -LiteralPath $ShortcutDir) {
        Get-ChildItem -LiteralPath $ShortcutDir -File -ErrorAction SilentlyContinue |
            Where-Object { $_.Extension -in @('.lnk', '.url') } |
            ForEach-Object { Copy-Item -LiteralPath $_.FullName -Destination $desktop -Force }
    }
} catch { }

Write-Log ("로그인 (사용 가능: ~{0:HH:mm})" -f $iv.End)

# 안내 창 (운영 끝나기 전에 닫히도록 시간 제한)
$msg = Format-Notice $notice['로그인 안내'] @{
    '운영시간' = (Get-WindowsText $s)
    '안쓰는분' = $s.IdleMinutes
    '알림분전' = ((@($s.WarnMinutes | Sort-Object -Descending) | ForEach-Object { "$($_)분 전" }) -join ', ')
}
$extra = ''
if ($iv.Allow -and $iv.Allow.End -gt $now) {
    $extra = Format-Notice $notice['연장 안내'] @{ '허용끝' = ('{0:HH:mm}' -f $iv.Allow.End) }
}
$secs = [int][Math]::Max(15, [Math]::Min(300, ($iv.End - (Get-Date)).TotalSeconds - 60))
try {
    [void](Show-LoginNotice -Text $msg -Extra $extra -TimeoutSec $secs)
} catch {
    # 꾸민 창에 문제가 생기면 기본 창으로
    Write-Log "꾸민 안내 창 오류: $($_.Exception.Message)"
    [void](Show-BigDialog -Message ($msg + "`r`n`r`n" + $extra) -Buttons @('확인했어요') -TimeoutSec $secs)
}

# 4) 지켜보기
function Show-EndWarning($s, $iv) {
    $notice = Read-Notice
    $left = ($iv.End - (Get-Date)).TotalSeconds
    if ($left -lt 10) { return }
    $msg = Format-Notice $notice['종료 알림'] @{
        '남은분'   = [int][Math]::Ceiling($left / 60)
        '종료시각' = ('{0:HH:mm}' -f $iv.End)
        '파일목록' = (Get-UserFilesText)
    }
    $buttons = @('알겠어요')
    if ($iv.BreakUntil -and $s.BreakApprove) {
        $msg += "`r`n`r`n" + (Format-Notice $notice['점심시간 승인'] @{ '쉬는시간끝' = ('{0:HH:mm}' -f $iv.BreakUntil) })
        $buttons = @('선생님 승인 받기', '알겠어요')
    }
    $timeout = [int][Math]::Max(5, [Math]::Min(240, $left - 15))
    $r = Show-BigDialog -Title '곧 종료돼요' -Message $msg -Buttons $buttons -TimeoutSec $timeout
    if ($r -eq '선생님 승인 받기') {
        try {
            $argLine = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{0}\Extend.ps1" -Until {1:HH:mm}' -f $ESoopDir, $iv.BreakUntil
            Start-Process -FilePath 'powershell.exe' -ArgumentList $argLine -Verb RunAs -WindowStyle Hidden
        } catch {
            Write-Log '점심시간 승인 취소됨'
        }
    }
}

$warned = @{}
while ($true) {
    $s = Read-Settings
    $now = Get-Date
    $iv = Get-CurrentInterval $s $now
    if (-not $iv) {
        $notice = Read-Notice
        $msg = Format-Notice $notice['운영 시간 아님'] @{ '운영시간' = (Get-WindowsText $s) }
        [void](Show-BigDialog -Message $msg -Buttons @('확인') -TimeoutSec 15)
        Invoke-Logoff '운영 시간 끝'
    }

    # 점심시간 (공식 운영 시간 아님): 시작되면 한 번 안내 창 + 끝날 때까지 화면 맨 위 안내 띠
    $ab = Get-AbsentInterval $s $now
    if ($ab) {
        $akey = 'absent-' + $ab.Start.ToString('yyyyMMddHHmm')
        if (-not $warned[$akey]) {
            $warned[$akey] = $true
            try {
                Start-Process -FilePath "$env:WINDIR\System32\wscript.exe" -ArgumentList ('"{0}\run.vbs" Banner.ps1 -Until {1:HH:mm}' -f $ESoopDir, $ab.End)
            } catch { Write-Log "안내 띠 실행 실패: $($_.Exception.Message)" }
            $notice = Read-Notice
            $msg = Format-Notice $notice['점심시간 안내'] @{ '점심시작' = ('{0:HH:mm}' -f $ab.Start); '점심끝' = ('{0:HH:mm}' -f $ab.End) }
            # "제목:" 줄이 있으면 꾸민 창, 선생님이 평범한 글로 바꿨으면 기본 창
            $shown = $false
            if ($msg -match '(?m)^\s*제목\s*:') {
                try {
                    [void](Show-LoginNotice -Text $msg -Button '알겠어요' -TimeoutSec 120 -WindowTitle '점심시간 안내' -Tone yellow)
                    $shown = $true
                } catch { Write-Log "꾸민 점심시간 안내 실패: $($_.Exception.Message)" }
            }
            if (-not $shown) {
                $plain = ($msg -split "`r?`n" | ForEach-Object { $_ -replace '^\s*(머리말|제목|꼬리말)\s*:\s*', '' -replace '^\s*(!!|!|-!|-)\s*', '' }) -join "`r`n"
                [void](Show-BigDialog -Title '점심시간 안내' -Message $plain -Buttons @('알겠어요') -TimeoutSec 120)
            }
            continue
        }
    }

    # 종료 알림 (예: 10분 전, 5분 전). 같은 종료 시각에는 한 번씩만.
    $left = ($iv.End - $now).TotalSeconds
    $key = $iv.End.ToString('yyyyMMddHHmm')
    $due = @($s.WarnMinutes | Where-Object { $left -le $_ * 60 -and -not $warned["$key-$_"] } | Sort-Object) | Select-Object -First 1
    if ($null -ne $due) {
        foreach ($w in $s.WarnMinutes) { if ($w -ge $due) { $warned["$key-$w"] = $true } }
        Show-EndWarning $s $iv
        continue
    }

    # 오래 안 씀
    if ($s.IdleMinutes -gt 0 -and [ESoop.Idle]::Seconds() -ge $s.IdleMinutes * 60) {
        $notice = Read-Notice
        $r = Show-BigDialog -Title '계속 쓰시나요?' -Message $notice['오래 안 씀'] -Buttons @('계속 쓸게요') -TimeoutSec $s.IdleWaitSeconds -TimeoutFormat '{0}초 뒤에 자동으로 종료돼요.'
        if ($r -ne '계속 쓸게요') { Invoke-Logoff '오래 안 씀' }
        continue
    }

    Start-Sleep -Seconds 10
}
