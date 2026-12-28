import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

test('F32 시작과 30분 주기 확인, 중복 조회 차단, 실패와 창 종료', async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'forma-poll-'))
  const version = '0.6.2'
  const entry = { version, date: '2026-12-28', notes: '테스트' }
  writeFileSync(join(home, 'updates.json'), JSON.stringify(entry))
  const app = Object.assign(new EventEmitter(), { getPath: () => home, getVersion: () => version })
  const origin = 'http://127.0.0.1:4173'
  const frame = { url: origin + '/' }
  const messages = []
  const wc = Object.assign(new EventEmitter(), {
    mainFrame: frame,
    getURL: () => frame.url,
    send: (channel, state) => messages.push(state),
  })
  const parent = Object.assign(new EventEmitter(), { webContents: wc, isDestroyed: () => false })
  let action
  const ipcMain = {
    handle: (_, handler) => {
      action = handler
    },
  }
  const calls = []
  const prompts = []
  const dialog = {
    showMessageBoxSync: (_, options) => {
      prompts.push(options.message)
      return 0
    },
  }
  const feed = await import('./updater/feed.mjs')
  t.mock.module('./updater/feed.mjs', { exports: { ...feed, managed: () => true } })
  t.mock.module('electron', { exports: { app, ipcMain, BrowserWindow: class {}, dialog, shell: {} } })
  t.mock.module('node:child_process', {
    exports: {
      execFile(command, args, options, done) {
        assert.equal(command, 'gh')
        assert.equal(args[0], 'api')
        calls.push(done)
      },
      spawn: assert.fail,
      spawnSync: assert.fail,
    },
  })
  const { setupUpdates } = await import('./updater/main.mjs')
  const updates = setupUpdates(parent, home, origin)
  t.mock.timers.enable({ apis: ['setInterval'] })
  const startup = updates.startup()
  const finish = async (next) => {
    const callback = calls.shift()
    if (next) callback(null, { stdout: JSON.stringify({ ...entry, version: next }) })
    else callback(Error('offline'))
    await new Promise((resolve) => setImmediate(resolve))
  }
  assert.equal(calls.length, 1)
  await finish(version)
  await startup
  assert.equal(messages.at(-1), null)
  const period = 1800000
  t.mock.timers.tick(period - 1)
  assert.equal(calls.length, 0)
  t.mock.timers.tick(1)
  t.mock.timers.tick(period)
  assert.equal(calls.length, 1)
  await finish('0.7.0')
  assert.equal(messages.at(-1).target, '0.7.0')
  const event = { sender: wc, senderFrame: frame }
  await assert.rejects(action({ ...event, senderFrame: {} }, 'install', '0.7.0'))
  await action(event, 'install', '9.9.9')
  assert.deepEqual(prompts, [])
  await action(event, 'install', '0.7.0')
  assert.deepEqual(prompts, ['Forma 0.7.0 버전으로 업데이트할까요?'])
  assert.equal(updates.cancel(), false)
  assert.equal(messages.at(-1).busy, false)
  assert.equal(calls.length, 0)
  t.mock.timers.tick(period)
  await finish(null)
  assert.equal(messages.at(-1), null)
  t.mock.timers.tick(period)
  await finish('0.7.1')
  assert.equal(messages.at(-1).target, '0.7.1')
  parent.emit('closed')
  t.mock.timers.tick(period)
  assert.equal(calls.length, 0)
})
