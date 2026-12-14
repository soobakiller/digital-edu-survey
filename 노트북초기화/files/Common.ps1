# e숲 노트북 초기화 - 여러 스크립트가 같이 쓰는 함수 모음
# (이 파일은 다른 스크립트가 불러서 씀. 직접 실행하지 않음)

$ESoopDir     = 'C:\eSoop'
$DataDir      = Join-Path $ESoopDir 'data'
$SettingsFile = Join-Path $ESoopDir '설정.txt'
$NoticeFile   = Join-Path $ESoopDir '안내문.txt'
$ShortcutDir  = Join-Path $ESoopDir '바로가기'
$AllowFile    = Join-Path $DataDir 'allow.txt'
$LogFile      = Join-Path $DataDir 'log.txt'
$EduUser      = 'eduuser'
$EduFullName  = '교육용'

function Test-Admin {
    $p = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
    return $p.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

function Write-Log([string]$msg) {
    try {
        if ((Test-Path -LiteralPath $LogFile) -and (Get-Item -LiteralPath $LogFile).Length -gt 1MB) {
            Move-Item -LiteralPath $LogFile -Destination "$LogFile.old" -Force
        }
        $who = [Environment]::UserName
        Add-Content -LiteralPath $LogFile -Value ("{0:yyyy-MM-dd HH:mm:ss} [{1}] {2}" -f (Get-Date), $who, $msg) -Encoding UTF8
    } catch { }
}

function Test-Yes([string]$v) {
    return @('예', '네', 'yes', 'y', 'true', '1', '켜기', '켬') -contains $v.Trim().ToLower()
}

# ---------- 설정 ----------
function Read-Settings {
    $s = @{
        Windows         = @('09:30-17:30')
        AbsentTimes     = @('12:30-13:30')
        BannerIntervalMinutes = 10
        BannerShowSeconds     = 20
        BreakApprove    = $true
        IdleMinutes     = 30
        IdleWaitSeconds = 60
        WarnMinutes     = @(10, 5)
        ExtendMaxTime   = '21:00'
        CleanPublic     = $false
        ExtraFolders    = @()
    }
    if (-not (Test-Path -LiteralPath $SettingsFile)) { return $s }
    foreach ($line in (Get-Content -LiteralPath $SettingsFile -Encoding UTF8)) {
        $t = $line.Trim()
        if ($t -eq '' -or $t.StartsWith('#')) { continue }
        $i = $t.IndexOf('=')
        if ($i -lt 1) { continue }
        $k = $t.Substring(0, $i).Trim()
        $v = $t.Substring($i + 1).Trim()
        switch ($k) {
            '운영시간' {
                $w = @($v -split '[,，]' | ForEach-Object { $_.Trim() } |
                    Where-Object { $_ -match '^\d{1,2}:\d{2}\s*[-~]\s*\d{1,2}:\d{2}$' })
                if ($w.Count -gt 0) { $s.Windows = $w }
            }
            { $_ -in @('점심안내시간', '담당자부재시간') } {
                # 비워 두면 안내 안 함
                $s.AbsentTimes = @($v -split '[,，]' | ForEach-Object { $_.Trim() } |
                    Where-Object { $_ -match '^\d{1,2}:\d{2}\s*[-~]\s*\d{1,2}:\d{2}$' })
            }
            '안내띠간격분'   { if ($v -match '^\d+$' -and [int]$v -ge 1) { $s.BannerIntervalMinutes = [int]$v } }
            '안내띠보이는초' { if ($v -match '^\d+$' -and [int]$v -ge 3) { $s.BannerShowSeconds = [int]$v } }
            '쉬는시간승인버튼' { $s.BreakApprove = Test-Yes $v }
            '안쓰면종료분'     { if ($v -match '^\d+$') { $s.IdleMinutes = [int]$v } }
            '안쓸때기다림초'   { if ($v -match '^\d+$' -and [int]$v -ge 10) { $s.IdleWaitSeconds = [int]$v } }
            '종료알림분전' {
                $n = @($v -split '[,，\s]+' | Where-Object { $_ -match '^\d+$' } | ForEach-Object { [int]$_ } | Where-Object { $_ -gt 0 })
                if ($n.Count -gt 0) { $s.WarnMinutes = $n }
            }
            '연장최대시각' { if ($v -match '^\d{1,2}:\d{2}$') { $s.ExtendMaxTime = $v } }
            '공용폴더정리' { $s.CleanPublic = Test-Yes $v }
            '추가정리폴더' { $s.ExtraFolders = @($v -split ';' | ForEach-Object { $_.Trim() } | Where-Object { $_ }) }
        }
    }
    return $s
}

# ---------- 시간 계산 ----------
function ConvertTo-DayTime([string]$hhmm, [datetime]$day) {
    $p = $hhmm.Trim().Split(':')
    return $day.Date.AddHours([int]$p[0]).AddMinutes([int]$p[1])
}

# 오늘의 운영 시간 목록 (Start, End)
function Get-DayWindows($s, [datetime]$now) {
    return @(Get-DayRanges $s.Windows $now)
}

# 지금이 점심시간 안내 시간(공식 운영 시간 아님)이면 그 구간 (Start, End), 아니면 $null
function Get-AbsentInterval($s, [datetime]$now) {
    return (@(Get-DayRanges $s.AbsentTimes $now) | Where-Object { $_.Start -le $now -and $now -lt $_.End } | Select-Object -First 1)
}

# "09:30-12:30" 같은 글 목록 → 오늘 날짜의 (Start, End) 목록
function Get-DayRanges($ranges, [datetime]$now) {
    $list = @()
    foreach ($w in @($ranges)) {
        if (-not $w) { continue }
        $p = @($w -split '\s*[-~]\s*')
        if ($p.Count -ne 2) { continue }
        $a = ConvertTo-DayTime $p[0] $now
        $b = ConvertTo-DayTime $p[1] $now
        if ($b -gt $a) { $list += [pscustomobject]@{ Start = $a; End = $b } }
    }
    return @($list | Sort-Object Start)
}

function Get-WindowsText($s) {
    $wins = Get-DayWindows $s (Get-Date)
    return (@($wins | ForEach-Object { '{0:HH:mm}~{1:HH:mm}' -f $_.Start, $_.End }) -join ', ')
}

# 선생님 허용(연장·점심시간) 읽기. 없거나 잘못되면 $null
function Read-Allow {
    if (-not (Test-Path -LiteralPath $AllowFile)) { return $null }
    try {
        $start = $null; $end = $null
        foreach ($line in (Get-Content -LiteralPath $AllowFile -Encoding UTF8)) {
            if ($line -match '^\s*시작\s*=\s*(.+)$') { $start = [datetime]::ParseExact($Matches[1].Trim(), 'yyyy-MM-dd HH:mm', $null) }
            if ($line -match '^\s*끝\s*=\s*(.+)$')   { $end   = [datetime]::ParseExact($Matches[1].Trim(), 'yyyy-MM-dd HH:mm', $null) }
        }
        if ($start -and $end -and $end -gt $start) { return [pscustomobject]@{ Start = $start; End = $end } }
    } catch { }
    return $null
}

function Write-Allow([datetime]$start, [datetime]$end) {
    if (-not (Test-Path -LiteralPath $DataDir)) { New-Item -ItemType Directory -Path $DataDir -Force | Out-Null }
    $text = "시작={0:yyyy-MM-dd HH:mm}`r`n끝={1:yyyy-MM-dd HH:mm}" -f $start, $end
    Set-Content -LiteralPath $AllowFile -Value $text -Encoding UTF8
    Write-Log ("사용 허용: {0:HH:mm} ~ {1:HH:mm}" -f $start, $end)
}

function Remove-Allow([string]$why) {
    if (Test-Path -LiteralPath $AllowFile) {
        Remove-Item -LiteralPath $AllowFile -Force -ErrorAction SilentlyContinue
        Write-Log "허용 삭제 ($why)"
    }
}

# 지금 쓸 수 있는 구간. 운영 시간과 선생님 허용을 합쳐서 계산.
# 반환: Start, End(이 시각에 종료), BreakUntil(점심시간처럼 다음 운영 시작 시각, 없으면 $null), Allow
# 지금 쓸 수 없으면 $null
function Get-CurrentInterval($s, [datetime]$now) {
    $wins = @(Get-DayWindows $s $now)
    $all = @($wins | ForEach-Object { [pscustomobject]@{ Start = $_.Start; End = $_.End } })
    $allow = Read-Allow
    if ($allow -and $allow.End -gt $now) { $all += [pscustomobject]@{ Start = $allow.Start; End = $allow.End } }
    $all = @($all | Sort-Object Start)

    $merged = New-Object System.Collections.ArrayList
    foreach ($x in $all) {
        if ($merged.Count -gt 0 -and $x.Start -le $merged[$merged.Count - 1].End.AddMinutes(1)) {
            $last = $merged[$merged.Count - 1]
            if ($x.End -gt $last.End) { $last.End = $x.End }
        } else {
            [void]$merged.Add([pscustomobject]@{ Start = $x.Start; End = $x.End })
        }
    }
    foreach ($m in $merged) {
        if ($m.Start -le $now -and $now -lt $m.End) {
            $breakUntil = $null
            $endsWindow = @($wins | Where-Object { $_.End -eq $m.End }).Count -gt 0
            $next = @($wins | Where-Object { $_.Start -gt $m.End }) | Select-Object -First 1
            if ($endsWindow -and $next) { $breakUntil = $next.Start }
            return [pscustomobject]@{ Start = $m.Start; End = $m.End; BreakUntil = $breakUntil; Allow = $allow }
        }
    }
    return $null
}

# ---------- 안내문 ----------
$DefaultNotice = @{
    '로그인 안내' = @"
머리말: 디지털 e숲 공용 노트북
제목: 쓰시기 전에 꼭 읽어 주세요
! 사용이 끝나면 모든 파일과 로그인 기록이 자동으로 지워져요
!! 필요한 파일은 USB나 메일로 꼭 옮겨 두세요
1. 이용 시간을 확인해 주세요
- 공식 운영 시간: 09:30~12:30, 13:30~17:30
- 점심시간(12:30~13:30)에도 쓸 수 있지만, 공식 운영 시간은 아니에요
- 공식 운영 시간이 아닐 때 생긴 문제는 도와드리기 어려운 점 양해 부탁드려요
- 17:30 이후에는 선생님 승인이 있어야 해요
2. 이럴 때 자동으로 꺼져요
- 17:30 운영이 끝날 때 ({알림분전}에 알려 드려요)
- {안쓰는분}분 동안 사용하지 않을 때
-! 저장하지 않은 작업은 사라져요
3. 다 쓰면 바탕화면 [사용 끝내기]를 누르세요
- 직접 파일을 지우지 않아도 돼요. 그냥 가셔도 자동으로 지워져요.
꼬리말: 궁금한 점은 디지털 e숲 선생님께 말씀해 주세요
"@
    '연장 안내' = '※ 선생님 허용으로 {허용끝}까지 사용할 수 있어요.'
    '사용 끝내기 확인' = @"
정말 끝내시겠어요?

아래 파일들이 모두 지워지고 되돌릴 수 없어요.
{파일목록}

필요한 파일은 USB나 메일로 옮기셨나요?
"@
    '종료 알림' = @"
{남은분}분 뒤({종료시각}) 자동으로 종료돼요.

종료되면 아래 파일들이 모두 지워져요.
{파일목록}

필요한 파일은 지금 USB나 메일로 옮겨 두세요.
"@
    '점심시간 승인' = @"
점심시간({쉬는시간끝}까지)에도 계속 쓰려면 선생님께 말씀해 주세요.
선생님이 [선생님 승인 받기]를 누르고 비밀번호를 넣어요.
"@
    '운영 시간 아님' = @"
지금은 운영 시간이 아니에요.
운영 시간: {운영시간}

잠시 후 자동으로 종료돼요.
쓰시려면 선생님께 말씀해 주세요.
"@
    '오래 안 씀' = @"
한동안 사용하지 않으셨어요.

계속 쓰시려면 [계속 쓸게요]를 눌러 주세요.
누르지 않으면 잠시 후 자동으로 종료되고, 파일이 모두 지워져요.
"@
    '점심시간 안내' = @"
머리말: 디지털 e숲 공용 노트북
제목: 지금은 점심시간이에요
!{점심시작} ~ {점심끝}은 공식 운영 시간이 아니에요
!!노트북은 그대로 계속 쓰셔도 돼요
1. 이 시간에 생긴 문제는 도와드리기 어려워요
- 너그럽게 양해 부탁드려요
2. 중요한 파일은 미리 옮겨 두세요
- USB나 메일로 옮겨 두면 안심이에요
꼬리말: {점심끝}부터 다시 공식 운영 시간이에요
"@
    '점심시간 띠' = '점심시간({점심시작}~{점심끝})은 공식 운영 시간이 아니에요  ·  이 시간에 생긴 문제는 도와드리기 어려워요'
    '정리 중' = @"
이전 사용 기록을 정리하고 있어요.
잠시 후 다시 로그인해 주세요.

계속 이 화면이 나오면 선생님께 말씀해 주세요.
"@
}

function Read-Notice {
    $d = @{}
    foreach ($k in $DefaultNotice.Keys) { $d[$k] = $DefaultNotice[$k] }
    if (-not (Test-Path -LiteralPath $NoticeFile)) { return $d }
    $cur = $null
    $buf = New-Object System.Collections.Generic.List[string]
    foreach ($line in (Get-Content -LiteralPath $NoticeFile -Encoding UTF8)) {
        if ($line -match '^\s*\[(.+)\]\s*$') {
            if ($cur -and ($buf -join '').Trim()) { $d[$cur] = ($buf -join "`r`n").Trim() }
            $cur = $Matches[1].Trim()
            $buf.Clear()
        } elseif ($cur -and -not $line.TrimStart().StartsWith('#')) {
            $buf.Add($line)
        }
    }
    if ($cur -and ($buf -join '').Trim()) { $d[$cur] = ($buf -join "`r`n").Trim() }
    return $d
}

function Format-Notice([string]$text, [hashtable]$map) {
    foreach ($k in $map.Keys) { $text = $text.Replace('{' + $k + '}', [string]$map[$k]) }
    return $text
}

# ---------- 지워질 파일 목록 (교육용 계정에서 실행) ----------
function Get-UserFolders {
    $o = [ordered]@{}
    $o['바탕화면'] = [Environment]::GetFolderPath('Desktop')
    $o['다운로드'] = Join-Path $env:USERPROFILE 'Downloads'
    $o['문서']     = [Environment]::GetFolderPath('MyDocuments')
    $o['사진']     = [Environment]::GetFolderPath('MyPictures')
    $o['동영상']   = [Environment]::GetFolderPath('MyVideos')
    $o['음악']     = [Environment]::GetFolderPath('MyMusic')
    return $o
}

function Get-UserFilesText($folders = $null) {
    if (-not $folders) { $folders = Get-UserFolders }
    $lines = @()
    foreach ($label in $folders.Keys) {
        $path = $folders[$label]
        if (-not $path -or -not (Test-Path -LiteralPath $path)) { continue }
        $items = @(Get-ChildItem -LiteralPath $path -ErrorAction SilentlyContinue |
            Where-Object { $_.Name -ne 'desktop.ini' -and $_.Extension -notin @('.lnk', '.url') })
        if ($items.Count -eq 0) { continue }
        $names = @($items | Select-Object -First 4 | ForEach-Object { $_.Name })
        $more = if ($items.Count -gt 4) { ' …' } else { '' }
        $lines += ('■ {0}: {1}{2} ({3}개)' -f $label, ($names -join ', '), $more, $items.Count)
    }
    if ($lines.Count -eq 0) { return '(지울 파일이 없어요)' }
    return ($lines -join "`r`n")
}

# ---------- 큰 글씨 안내 창 ----------
function Initialize-UI {
    Add-Type -AssemblyName System.Windows.Forms
    Add-Type -AssemblyName System.Drawing
    if (-not ('ESoop.Dpi' -as [type])) {
        Add-Type -Namespace 'ESoop' -Name 'Dpi' -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();'
    }
    [void][ESoop.Dpi]::SetProcessDPIAware()
    [System.Windows.Forms.Application]::EnableVisualStyles()
}

# ---------- 로그인 안내 창 (인쇄용 안내문처럼 꾸민 창) ----------
# 안내문.txt [로그인 안내] 의 줄 모양:
#   머리말: 작은 파란 글씨      제목: 큰 제목      꼬리말: 맨 아래 파란 상자
#   ! 빨간 상자 큰 글씨         !! 빨간 상자 작은 글씨
#   1. 파란 번호 항목 제목      - 그 항목 설명      -! 빨간 설명
function ConvertFrom-LoginNotice([string]$Text) {
    $d = [pscustomobject]@{
        Head = '디지털 e숲 공용 노트북'; Title = '사용 전에 꼭 읽어 주세요'; Foot = ''
        Alerts = New-Object System.Collections.ArrayList
        AlertSmall = New-Object System.Collections.ArrayList
        Items = New-Object System.Collections.ArrayList
        Plain = New-Object System.Collections.ArrayList
    }
    foreach ($raw in ($Text -split "`r?`n")) {
        $l = $raw.Trim()
        if (-not $l) { continue }
        if ($l -match '^머리말\s*:\s*(.*)$') { $d.Head = $Matches[1].Trim(); continue }
        if ($l -match '^제목\s*:\s*(.*)$')   { $d.Title = $Matches[1].Trim(); continue }
        if ($l -match '^꼬리말\s*:\s*(.*)$') { $d.Foot = $Matches[1].Trim(); continue }
        if ($l.StartsWith('!!')) { [void]$d.AlertSmall.Add($l.Substring(2).Trim()); continue }
        if ($l.StartsWith('!'))  { [void]$d.Alerts.Add($l.Substring(1).Trim()); continue }
        if ($l -match '^\d+\s*[.)]\s*(.+)$') {
            [void]$d.Items.Add([pscustomobject]@{ Head = $Matches[1].Trim(); Lines = (New-Object System.Collections.ArrayList) })
            continue
        }
        $red = $false
        if ($l -match '^-(!?)\s*(.+)$') { $red = ($Matches[1] -eq '!'); $l = $Matches[2].Trim() }
        else { $l = $l.TrimStart([char[]]'●•· ') }
        $o = [pscustomobject]@{ Text = $l; Red = $red }
        if ($d.Items.Count -gt 0) { [void]$d.Items[$d.Items.Count - 1].Lines.Add($o) } else { [void]$d.Plain.Add($o) }
    }
    return $d
}

function Show-LoginNotice {
    param(
        [string]$Text,
        [string]$Extra = '',
        [int]$TimeoutSec = 0,
        [string]$Button = '확인했어요',
        [string]$WindowTitle = 'e숲 노트북',
        [ValidateSet('red', 'yellow')][string]$Tone = 'red',   # 강조 상자 색: 빨강(경고) / 노랑(안내)
        [string]$SnapshotPath = ''
    )
    $d = ConvertFrom-LoginNotice $Text
    $blue      = [System.Drawing.Color]::FromArgb(29, 78, 216)
    $lightBlue = [System.Drawing.Color]::FromArgb(239, 246, 255)
    $red       = [System.Drawing.Color]::FromArgb(185, 28, 28)
    $redLine   = [System.Drawing.Color]::FromArgb(220, 38, 38)
    $redBg     = [System.Drawing.Color]::FromArgb(254, 242, 242)
    $ink       = [System.Drawing.Color]::FromArgb(17, 17, 17)
    $alertText = $red
    if ($Tone -eq 'yellow') {
        $redLine   = [System.Drawing.Color]::FromArgb(202, 138, 4)
        $redBg     = [System.Drawing.Color]::FromArgb(254, 249, 195)
        $alertText = [System.Drawing.Color]::FromArgb(113, 63, 18)
    }
    $g = [System.Drawing.Graphics]::FromHwnd([IntPtr]::Zero); $dpi = $g.DpiX / 96.0; $g.Dispose()
    $wa = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
    $state = @{ Result = 'closed'; Left = $TimeoutSec }

    $scale = 1.0
    while ($true) {
        $px = { param($v) [int][Math]::Round($v * $dpi * $scale) }
        $font = { param($size, $bold) New-Object System.Drawing.Font('Malgun Gothic', [single]($size * $scale), $(if ($bold) { [System.Drawing.FontStyle]::Bold } else { [System.Drawing.FontStyle]::Regular })) }
        $W = [int][Math]::Min((& $px 820), $wa.Width - (& $px 80))
        $newLabel = {
            param($text, $f, $color, $width, $center)
            $l = New-Object System.Windows.Forms.Label
            $l.Text = $text; $l.Font = $f; $l.ForeColor = $color; $l.AutoSize = $true
            $l.MaximumSize = New-Object System.Drawing.Size($width, 0)
            if ($center) { $l.MinimumSize = New-Object System.Drawing.Size($width, 0); $l.TextAlign = 'MiddleCenter' }
            $l.Margin = New-Object System.Windows.Forms.Padding(0)
            return $l
        }

        $form = New-Object System.Windows.Forms.Form
        $form.Text = $WindowTitle
        $form.TopMost = $true; $form.StartPosition = 'CenterScreen'; $form.FormBorderStyle = 'FixedDialog'
        $form.ControlBox = $false; $form.AutoSize = $true; $form.AutoSizeMode = 'GrowAndShrink'
        $form.BackColor = [System.Drawing.Color]::White
        $form.Padding = New-Object System.Windows.Forms.Padding(0, 0, (& $px 28), (& $px 16))

        $root = New-Object System.Windows.Forms.FlowLayoutPanel
        $root.FlowDirection = 'TopDown'; $root.WrapContents = $false; $root.AutoSize = $true; $root.AutoSizeMode = 'GrowAndShrink'
        $root.Location = New-Object System.Drawing.Point((& $px 28), (& $px 18))
        $form.Controls.Add($root)

        # 머리말 + 제목 + 파란 줄
        if ($d.Head) { $root.Controls.Add((& $newLabel $d.Head (& $font 13 $true) $blue $W $true)) }
        $t = & $newLabel $d.Title (& $font 26 $true) $ink $W $true
        $t.Margin = New-Object System.Windows.Forms.Padding(0, (& $px 2), 0, (& $px 8))
        $root.Controls.Add($t)
        $bar = New-Object System.Windows.Forms.Panel
        $bar.BackColor = $blue; $bar.Size = New-Object System.Drawing.Size($W, (& $px 6))
        $bar.Margin = New-Object System.Windows.Forms.Padding(0, 0, 0, (& $px 14))
        $root.Controls.Add($bar)

        # 빨간 강조 상자
        if ($d.Alerts.Count -gt 0 -or $d.AlertSmall.Count -gt 0) {
            $border = & $px 3; $pad = & $px 12
            $outer = New-Object System.Windows.Forms.Panel
            $outer.BackColor = $redLine; $outer.AutoSize = $true; $outer.AutoSizeMode = 'GrowAndShrink'
            $outer.Padding = New-Object System.Windows.Forms.Padding(0, 0, $border, $border)
            $outer.Margin = New-Object System.Windows.Forms.Padding(0, 0, 0, (& $px 14))
            $inner = New-Object System.Windows.Forms.FlowLayoutPanel
            $inner.FlowDirection = 'TopDown'; $inner.WrapContents = $false; $inner.AutoSize = $true; $inner.AutoSizeMode = 'GrowAndShrink'
            $inner.BackColor = $redBg; $inner.Padding = New-Object System.Windows.Forms.Padding($pad)
            $inner.Margin = New-Object System.Windows.Forms.Padding(0)
            $inner.Location = New-Object System.Drawing.Point($border, $border)
            $iw = $W - 2 * $border - 2 * $pad
            foreach ($a in $d.Alerts) { $inner.Controls.Add((& $newLabel $a (& $font 20 $true) $alertText $iw $true)) }
            foreach ($a in $d.AlertSmall) {
                $l = & $newLabel $a (& $font 15 $true) $ink $iw $true
                $l.Margin = New-Object System.Windows.Forms.Padding(0, (& $px 6), 0, 0)
                $inner.Controls.Add($l)
            }
            $outer.Controls.Add($inner)
            $root.Controls.Add($outer)
        }

        # 번호 없는 글
        foreach ($p in $d.Plain) {
            $l = & $newLabel $p.Text (& $font 15 $false) $(if ($p.Red) { $red } else { $ink }) $W $false
            $l.Margin = New-Object System.Windows.Forms.Padding(0, 0, 0, (& $px 6))
            $root.Controls.Add($l)
        }

        # 번호 항목
        $n = 0
        $circle = & $px 40
        $gap = & $px 14
        foreach ($it in $d.Items) {
            $n++
            $row = New-Object System.Windows.Forms.FlowLayoutPanel
            $row.FlowDirection = 'LeftToRight'; $row.WrapContents = $false; $row.AutoSize = $true; $row.AutoSizeMode = 'GrowAndShrink'
            $row.Margin = New-Object System.Windows.Forms.Padding(0, 0, 0, (& $px 12))
            $num = New-Object System.Windows.Forms.Label
            $num.Text = [string]$n; $num.AutoSize = $false; $num.Size = New-Object System.Drawing.Size($circle, $circle)
            $num.BackColor = $blue; $num.ForeColor = [System.Drawing.Color]::White; $num.Font = (& $font 17 $true); $num.TextAlign = 'MiddleCenter'
            $num.Margin = New-Object System.Windows.Forms.Padding(0, 0, $gap, 0)
            $path = New-Object System.Drawing.Drawing2D.GraphicsPath
            $path.AddEllipse(0, 0, $circle, $circle)
            $num.Region = New-Object System.Drawing.Region($path)
            $row.Controls.Add($num)
            $col = New-Object System.Windows.Forms.FlowLayoutPanel
            $col.FlowDirection = 'TopDown'; $col.WrapContents = $false; $col.AutoSize = $true; $col.AutoSizeMode = 'GrowAndShrink'
            $col.Margin = New-Object System.Windows.Forms.Padding(0)
            $cw = $W - $circle - $gap
            $h = & $newLabel $it.Head (& $font 18 $true) $ink $cw $false
            $h.Margin = New-Object System.Windows.Forms.Padding(0, (& $px 4), 0, (& $px 2))
            $col.Controls.Add($h)
            foreach ($ln in $it.Lines) {
                $l = & $newLabel ('• ' + $ln.Text) (& $font 15 $ln.Red) $(if ($ln.Red) { $red } else { $ink }) $cw $false
                $l.Margin = New-Object System.Windows.Forms.Padding(0, (& $px 2), 0, 0)
                $col.Controls.Add($l)
            }
            $row.Controls.Add($col)
            $root.Controls.Add($row)
        }

        # 선생님 허용 안내
        if ($Extra) {
            $l = & $newLabel $Extra (& $font 16 $true) $blue $W $true
            $l.BackColor = $lightBlue; $l.Padding = New-Object System.Windows.Forms.Padding((& $px 8))
            $l.Margin = New-Object System.Windows.Forms.Padding(0, 0, 0, (& $px 10))
            $root.Controls.Add($l)
        }
        # 꼬리말
        if ($d.Foot) {
            $l = & $newLabel $d.Foot (& $font 15 $true) $ink $W $true
            $l.BackColor = $lightBlue; $l.Padding = New-Object System.Windows.Forms.Padding((& $px 8))
            $l.Margin = New-Object System.Windows.Forms.Padding(0, (& $px 2), 0, (& $px 10))
            $root.Controls.Add($l)
        }
        # 남은 시간 + 버튼
        $cd = & $newLabel '' (& $font 12 $false) ([System.Drawing.Color]::DimGray) $W $true
        if ($TimeoutSec -gt 0) { $cd.Text = ('{0}초 뒤에 자동으로 닫혀요.' -f $TimeoutSec); $root.Controls.Add($cd) }
        $btn = New-Object System.Windows.Forms.Button
        $btn.Text = $Button; $btn.Font = (& $font 18 $true); $btn.AutoSize = $true
        $btn.MinimumSize = New-Object System.Drawing.Size((& $px 260), (& $px 60))
        $btn.BackColor = $blue; $btn.ForeColor = [System.Drawing.Color]::White; $btn.FlatStyle = 'Flat'
        $btn.FlatAppearance.BorderSize = 0
        $bw = [Math]::Max($btn.MinimumSize.Width, $btn.PreferredSize.Width)
        $btn.Margin = New-Object System.Windows.Forms.Padding([int](($W - $bw) / 2), (& $px 6), 0, 0)
        $btn.Tag = $state
        $btn.Add_Click({ $this.Tag.Result = $this.Text; $this.FindForm().Close() })
        $root.Controls.Add($btn)
        $form.AcceptButton = $btn

        $form.PerformLayout()
        if ($form.PreferredSize.Height -le ($wa.Height - (& $px 20)) -or $scale -le 0.6) { break }
        $form.Dispose()
        $scale -= 0.08
    }

    $timer = $null
    if ($TimeoutSec -gt 0) {
        $timer = New-Object System.Windows.Forms.Timer
        $timer.Interval = 1000
        $timer.Tag = @{ State = $state; Label = $cd; Form = $form }
        $timer.Add_Tick({
            $t = $this.Tag
            $t.State.Left--
            if ($t.State.Left -le 0) { $this.Stop(); $t.State.Result = 'timeout'; $t.Form.Close() }
            else { $t.Label.Text = ('{0}초 뒤에 자동으로 닫혀요.' -f $t.State.Left) }
        })
        $timer.Start()
    }
    if ($SnapshotPath) {
        $form.Tag = $SnapshotPath
        $form.Add_Shown({
            # 확인용: 화면에 보이는 그대로 찍어 저장
            $this.Activate(); $this.Refresh()
            [System.Windows.Forms.Application]::DoEvents()
            Start-Sleep -Milliseconds 400
            $bmp = New-Object System.Drawing.Bitmap($this.Width, $this.Height)
            $gr = [System.Drawing.Graphics]::FromImage($bmp)
            $gr.CopyFromScreen($this.Location, [System.Drawing.Point]::Empty, $this.Size)
            $gr.Dispose()
            $bmp.Save([string]$this.Tag, [System.Drawing.Imaging.ImageFormat]::Png)
            $bmp.Dispose()
        })
    } else {
        $form.Add_Shown({ $this.Activate() })
    }
    [void]$form.ShowDialog()
    if ($timer) { $timer.Stop(); $timer.Dispose() }
    $form.Dispose()
    return $state.Result
}

# 버튼 글자를 돌려줌. 시간이 다 되면 'timeout', 창을 그냥 닫으면 'closed'
function Show-BigDialog {
    param(
        [string]$Title = 'e숲 노트북',
        [string]$Message = '',
        [string[]]$Buttons = @('확인'),
        [int]$TimeoutSec = 0,
        [string]$TimeoutFormat = '{0}초 뒤에 자동으로 닫혀요.',
        [string]$InputLabel = ''
    )
    $font    = New-Object System.Drawing.Font('Malgun Gothic', 16)
    $bold    = New-Object System.Drawing.Font('Malgun Gothic', 16, [System.Drawing.FontStyle]::Bold)
    $small   = New-Object System.Drawing.Font('Malgun Gothic', 13)
    $screen  = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
    $maxW    = [Math]::Max(400, [Math]::Min(1000, $screen.Width - 120))

    $form = New-Object System.Windows.Forms.Form
    $form.Text = $Title
    $form.TopMost = $true
    $form.StartPosition = 'CenterScreen'
    $form.FormBorderStyle = 'FixedDialog'
    $form.ControlBox = $false
    $form.ShowInTaskbar = $true
    $form.AutoSize = $true
    $form.AutoSizeMode = 'GrowAndShrink'
    $form.BackColor = [System.Drawing.Color]::White
    $form.Padding = New-Object System.Windows.Forms.Padding(0, 0, 28, 20)
    $form.Font = $font

    $layout = New-Object System.Windows.Forms.FlowLayoutPanel
    $layout.FlowDirection = 'TopDown'
    $layout.WrapContents = $false
    $layout.AutoSize = $true
    $layout.AutoSizeMode = 'GrowAndShrink'
    $layout.Location = New-Object System.Drawing.Point(28, 24)
    $form.Controls.Add($layout)

    $lbl = New-Object System.Windows.Forms.Label
    $lbl.Text = $Message
    $lbl.AutoSize = $true
    $lbl.MaximumSize = New-Object System.Drawing.Size($maxW, 0)
    $lbl.Margin = New-Object System.Windows.Forms.Padding(0, 0, 0, 16)
    $layout.Controls.Add($lbl)

    $box = $null
    if ($InputLabel) {
        $il = New-Object System.Windows.Forms.Label
        $il.Text = $InputLabel
        $il.AutoSize = $true
        $layout.Controls.Add($il)
        $box = New-Object System.Windows.Forms.TextBox
        $box.Width = 220
        $box.Margin = New-Object System.Windows.Forms.Padding(0, 4, 0, 16)
        $layout.Controls.Add($box)
    }

    $cd = New-Object System.Windows.Forms.Label
    $cd.AutoSize = $true
    $cd.Font = $small
    $cd.ForeColor = [System.Drawing.Color]::DimGray
    $cd.Margin = New-Object System.Windows.Forms.Padding(0, 0, 0, 12)
    if ($TimeoutSec -gt 0) { $cd.Text = ($TimeoutFormat -f $TimeoutSec); $layout.Controls.Add($cd) }

    $btnPanel = New-Object System.Windows.Forms.FlowLayoutPanel
    $btnPanel.AutoSize = $true
    $btnPanel.AutoSizeMode = 'GrowAndShrink'
    $btnPanel.WrapContents = $true
    $btnPanel.MaximumSize = New-Object System.Drawing.Size($maxW, 0)
    $layout.Controls.Add($btnPanel)

    $state = @{ Result = 'closed'; Left = $TimeoutSec; Input = '' }
    $first = $null
    foreach ($b in $Buttons) {
        $btn = New-Object System.Windows.Forms.Button
        $btn.Text = $b
        $btn.Font = $bold
        $btn.AutoSize = $true
        $btn.MinimumSize = New-Object System.Drawing.Size(180, 64)
        $btn.Padding = New-Object System.Windows.Forms.Padding(12, 4, 12, 4)
        $btn.Margin = New-Object System.Windows.Forms.Padding(0, 0, 12, 8)
        $btn.BackColor = [System.Drawing.Color]::FromArgb(235, 243, 255)
        $btn.Tag = $state
        $btn.Add_Click({
            $st = $this.Tag
            $st.Result = $this.Text
            $f = $this.FindForm()
            foreach ($c in $f.Controls[0].Controls) { if ($c -is [System.Windows.Forms.TextBox]) { $st.Input = $c.Text } }
            $f.Close()
        })
        $btnPanel.Controls.Add($btn)
        if (-not $first) { $first = $btn }
    }

    $timer = $null
    if ($TimeoutSec -gt 0) {
        $timer = New-Object System.Windows.Forms.Timer
        $timer.Interval = 1000
        $timer.Tag = @{ State = $state; Label = $cd; Form = $form; Format = $TimeoutFormat }
        $timer.Add_Tick({
            $t = $this.Tag
            $t.State.Left--
            if ($t.State.Left -le 0) {
                $this.Stop()
                $t.State.Result = 'timeout'
                $t.Form.Close()
            } else {
                $t.Label.Text = ($t.Format -f $t.State.Left)
            }
        })
        $timer.Start()
    }
    $form.Add_Shown({ $this.Activate() })
    [void]$form.ShowDialog()
    if ($timer) { $timer.Stop(); $timer.Dispose() }
    $form.Dispose()
    if ($InputLabel) { return [pscustomobject]@{ Result = $state.Result; Input = $state.Input } }
    return $state.Result
}
