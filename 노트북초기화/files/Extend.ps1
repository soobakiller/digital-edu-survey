# e숲 노트북 초기화 - 연장 사용 허용 (선생님 전용, 관리자 비밀번호 필요)
# -Until 13:30 처럼 주면 그 시각까지 바로 묻고, 없으면 시간을 고르는 창을 띄움

param([string]$Until = '')

. "$PSScriptRoot\Common.ps1"

if (-not (Test-Admin)) {
    $a = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{0}"' -f $PSCommandPath
    if ($Until) { $a += " -Until $Until" }
    try { Start-Process -FilePath 'powershell.exe' -ArgumentList $a -Verb RunAs -WindowStyle Hidden } catch { }
    exit
}

Initialize-UI
$s = Read-Settings
$now = Get-Date
$max = ConvertTo-DayTime $s.ExtendMaxTime $now
$title = '사용 허용 (선생님용)'

function Show-Done([datetime]$end) {
    [void](Show-BigDialog -Title $title -Message ("허용했어요.`r`n교육용 계정을 {0:HH:mm}까지 쓸 수 있어요.`r`n`r`n사용이 끝나면 허용은 자동으로 사라져요." -f $end) -Buttons @('확인') -TimeoutSec 20)
}

# 점심시간 승인처럼 시각이 정해진 경우
if ($Until -match '^\d{1,2}:\d{2}$') {
    $end = ConvertTo-DayTime $Until $now
    if ($end -le $now) { exit }
    $r = Show-BigDialog -Title $title -Message ("교육용 계정을 {0:HH:mm}까지 쓸 수 있게 허용할까요?" -f $end) -Buttons @('허용', '취소')
    if ($r -eq '허용') { Write-Allow $now $end; Show-Done $end }
    exit
}

# 시간 고르기
$iv = Get-CurrentInterval $s $now
$base = if ($iv) { $iv.End } else { $now }
$choices = [ordered]@{}
foreach ($m in @(30, 60, 120)) {
    $t = $base.AddMinutes($m)
    if ($t -gt $max) { $t = $max }
    if ($t -gt $now.AddMinutes(5)) { $choices[('{0:HH:mm}까지' -f $t)] = $t }
}

$cur = Read-Allow
$msg = "교육용 계정을 운영 시간 밖에도 쓸 수 있게 허용해요.`r`n"
if ($iv) { $msg += ("`r`n지금은 {0:HH:mm}에 자동 종료돼요." -f $iv.End) }
else     { $msg += "`r`n지금은 운영 시간이 아니에요." }
if ($cur -and $cur.End -gt $now) { $msg += ("`r`n현재 허용: {0:HH:mm}까지" -f $cur.End) }
$msg += ("`r`n`r`n언제까지 허용할까요? (최대 {0:HH:mm})" -f $max)

$buttons = @($choices.Keys) + @('직접 입력')
if ($cur) { $buttons += '허용 취소' }
$buttons += '닫기'
$r = Show-BigDialog -Title $title -Message $msg -Buttons $buttons

if ($choices.Contains($r)) {
    Write-Allow $now $choices[$r]; Show-Done $choices[$r]
} elseif ($r -eq '직접 입력') {
    $in = Show-BigDialog -Title $title -Message '몇 시까지 허용할까요?' -InputLabel '시각 (예: 19:30)' -Buttons @('허용', '취소')
    if ($in.Result -eq '허용') {
        $txt = $in.Input.Trim()
        if ($txt -match '^\d{1,2}:\d{2}$') {
            $end = ConvertTo-DayTime $txt $now
            if ($end -gt $max) { $end = $max }
            if ($end -gt $now) { Write-Allow $now $end; Show-Done $end }
            else { [void](Show-BigDialog -Title $title -Message '이미 지난 시각이에요. 다시 해 주세요.' -Buttons @('확인')) }
        } else {
            [void](Show-BigDialog -Title $title -Message '시각을 19:30 처럼 적어 주세요. 다시 해 주세요.' -Buttons @('확인'))
        }
    }
} elseif ($r -eq '허용 취소') {
    Remove-Allow '선생님이 취소'
    [void](Show-BigDialog -Title $title -Message '허용을 취소했어요. 이제 운영 시간에만 쓸 수 있어요.' -Buttons @('확인') -TimeoutSec 20)
}
