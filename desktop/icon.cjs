const { app, BrowserWindow } = require('electron')
const { writeFileSync, mkdirSync } = require('node:fs')
const path = 'build/icon.iconset'
mkdirSync(path, { recursive: true })
app.setPath('userData', require('node:path').resolve('build'))
app
  .whenReady()
  .then(async () => {
    const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true } })
    await win.loadURL('about:blank')
    for (const size of [16, 32, 128, 256, 512])
      for (const scale of [1, 2]) {
        const png = await win.webContents.executeJavaScript(`(()=>{
      const c=document.createElement('canvas'),ctx=c.getContext('2d')
      c.width=c.height=${size * scale}
      ctx.scale(c.width/1024,c.width/1024)
      const fill=ctx.createLinearGradient(0,90,0,925)
      fill.addColorStop(0,'#99657b')
      fill.addColorStop(1,'#593044')
      ctx.fillStyle=fill
      ctx.beginPath();ctx.roundRect(100,100,824,824,184);ctx.fill()
      ctx.fillStyle='#fff8f6'
      ctx.fill(new Path2D('M315 287H813L716 433H218Z M387 496H686L387 768Z'))
      return c.toDataURL().split(',')[1]
    })()`)
        writeFileSync(
          path + '/icon_' + size + 'x' + size + (scale === 2 ? '@2x' : '') + '.png',
          Buffer.from(png, 'base64'),
        )
      }
    app.quit()
  })
  .catch((e) => {
    console.error(e)
    app.exit(1)
  })
