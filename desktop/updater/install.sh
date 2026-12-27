#!/bin/sh
# Run from memory because the app bundle is replaced by Homebrew.
set -eu
umask 077
pid=$1
bundle=$2
version=$3
dir=$4
exec 9>>"$dir/install.lock"
/usr/bin/lockf -s -t 0 9 || exit 1
stage() {
  printf '%s %s %s\n' "$(date -u +%FT%TZ)" "$version" "$1" >> "$dir/update.log"
  printf '%s %s\n' "$version" "$1" > "$dir/result.new"
  mv "$dir/result.new" "$dir/result"
}
stop() {
  stage "$1"
  osascript -e 'display alert "Forma 업데이트를 완료하지 못했습니다" message "앱을 다시 열고 Forma 정보에서 로그를 확인하세요. 앱이 없으면 brew reinstall --cask 723poil/tap/forma 명령으로 복구하세요."'
  exit 1
}
stage backup
while kill -0 "$pid" 2>/dev/null; do sleep 1; done
osascript -l JavaScript - "$dir" "$version" "$$" 9>&- <<'JXA' &
ObjC.import('AppKit')
ObjC.bindFunction('getppid',['int',[]])
function run([dir,version,owner]){
 const app=$.NSApplication.sharedApplication
 app.setActivationPolicy($.NSApplicationActivationPolicyAccessory)
 const win=$.NSWindow.alloc.initWithContentRectStyleMaskBackingDefer($.NSMakeRect(0,0,400,126),$.NSWindowStyleMaskTitled,$.NSBackingStoreBuffered,false)
 win.title='Forma '+version+' 업데이트'
 win.center
 function label(y,size){
  const field=$.NSTextField.labelWithString('')
  field.frame=$.NSMakeRect(24,y,354,24)
  field.font=$.NSFont.systemFontOfSize(size)
  win.contentView.addSubview(field)
  return field
 }
 const title=label(78,16), note=label(16,12)
 const bar=$.NSProgressIndicator.alloc.initWithFrame($.NSMakeRect(24,56,352,14))
 bar.indeterminate=false
 bar.maxValue=5
 win.contentView.addSubview(bar)
 const steps=['backup','refresh','install','verify','launching']
 const names=['문서 백업 중','Homebrew 목록 갱신 중','다운로드 및 설치 중','설치 확인 중','앱을 다시 여는 중']
 const start=Date.now(),focus=dir+'/focus',files=$.NSFileManager.defaultManager
 let first=true
 while($.getppid()===Number(owner)){
  const result=ObjC.unwrap($.NSString.stringWithContentsOfFileEncodingError(dir+'/result',4,null))||''
  const i=steps.indexOf(result.trim().split(' ')[1])
  if(i<0)break
  bar.doubleValue=i+1
  title.stringValue=names[i]+'…'
  note.stringValue=(i+1)+'/5단계    '+Math.floor((Date.now()-start)/1000)+'초 경과    완료 후 자동으로 열립니다.'
  if(first||files.fileExistsAtPath(focus)){
   first=false
   files.removeItemAtPathError(focus,null)
   app.activateIgnoringOtherApps(true)
   win.makeKeyAndOrderFront(null)
  }
  const end=$.NSDate.dateWithTimeIntervalSinceNow(0.35)
  while(end.timeIntervalSinceNow>0){
   const event=app.nextEventMatchingMaskUntilDateInModeDequeue($.NSEventMaskAny,end,$.NSDefaultRunLoopMode,true)
   if(!event.isNil()) app.sendEvent(event)
   app.updateWindows
  }
 }
}
JXA
progress=$!
trap 'kill "$progress" 2>/dev/null || true' EXIT
home=$(dirname "$dir")
backup=$(mktemp -d "$dir/backup-XXXXXXXX") || stop backup-failed
for item in designs forma.json; do
  if [ -e "$home/$item" ]; then
    cp -pR "$home/$item" "$backup/" || stop backup-failed
    diff -qr "$home/$item" "$backup/$item" >/dev/null || stop backup-failed
  fi
done
stage refresh
brew update || stop refresh-failed
export HOMEBREW_NO_AUTO_UPDATE=1
cask=723poil/tap/forma
info=$(brew info --json=v2 --cask "$cask") || stop info-failed
available=$(printf '%s' "$info" | /usr/bin/plutil -extract casks.0.version raw -o - -) || stop info-failed
test "$available" = "$version" || stop mismatch
stage install
brew upgrade --cask "$cask" || stop install-failed
stage verify
actual=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$bundle/Contents/Info.plist") || stop missing
test "$actual" = "$version" || stop mismatch
codesign --verify --deep --strict "$bundle" || stop signature
stage launching
exec 9>&-
open "$bundle" || stop launch-failed
for i in $(seq 1 180); do
  test "$(cat "$dir/result")" = "$version launching" || exit 0
  sleep 1
done
stop launch-failed
