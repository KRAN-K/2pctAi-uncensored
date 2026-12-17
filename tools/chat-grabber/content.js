// Runs inside your own claude.ai tab, so the requests carry your own sign-in.
// Nothing leaves the browser except the two files you download.
;(function () {
  const L = self.GrabberLib
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  let running = false

  async function getJson(url, tries = 4) {
    for (let i = 0; i < tries; i++) {
      const res = await fetch(url, { credentials: 'include' })
      if (res.status === 429 || res.status >= 500) {
        await sleep(1500 * (i + 1))
        continue
      }
      if (!res.ok) throw new Error(`${res.status} for ${url.replace(/[0-9a-f-]{36}/g, '…')}`)
      return res.json()
    }
    throw new Error('Too many tries. Wait a minute and run it again.')
  }

  function overlay() {
    let el = document.getElementById('twopct-grabber')
    if (!el) {
      el = document.createElement('div')
      el.id = 'twopct-grabber'
      el.style.cssText = 'position:fixed;z-index:2147483647;right:16px;bottom:16px;padding:10px 14px;border-radius:10px;background:#111;color:#fff;font:14px system-ui;box-shadow:0 2px 12px #0008'
      document.body.appendChild(el)
    }
    return el
  }
  function say(text) {
    overlay().textContent = text
    try { chrome.runtime.sendMessage({ kind: 'progress', text }) } catch (e) { /* popup closed */ }
  }

  function save(name, data) {
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = name
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 10000)
  }

  async function run(opts) {
    if (running) return
    running = true
    try {
      say('Finding your account…')
      const org = L.pickOrg(await getJson('/api/organizations'))
      if (!org) throw new Error('Not signed in. Sign in to claude.ai in this tab first.')
      const base = `/api/organizations/${org}`
      const stamp = new Date().toISOString().slice(0, 10)

      if (opts.chats) {
        say('Listing your chats…')
        const list = await L.listAll((offset, limit) => getJson(`${base}/chat_conversations?limit=${limit}&offset=${offset}`), 100)
        const out = []
        let failed = 0
        for (let i = 0; i < list.length; i++) {
          say(`Chat ${i + 1} of ${list.length}`)
          try {
            const full = await getJson(`${base}/chat_conversations/${list[i].uuid}?tree=True&rendering_mode=messages&render_all_tools=true`)
            out.push(L.toExportConversation(full))
          } catch (e) {
            failed += 1
          }
          await sleep(250)
        }
        save(`claude-conversations-${stamp}.json`, out)
        say(`Saved ${out.length} chats${failed ? `, ${failed} could not be read` : ''}.`)
        await sleep(800)
      }

      if (opts.projects) {
        say('Listing your projects…')
        const list = await L.listAll((offset, limit) => getJson(`${base}/projects?limit=${limit}&offset=${offset}`), 100)
        const out = []
        for (let i = 0; i < list.length; i++) {
          say(`Project ${i + 1} of ${list.length}`)
          let docs = []
          try { docs = await getJson(`${base}/projects/${list[i].uuid}/docs`) } catch (e) { /* a project without readable docs still keeps its name and instructions */ }
          out.push(L.toExportProject(list[i], docs))
          await sleep(250)
        }
        save(`claude-projects-${stamp}.json`, out)
        say(`Saved ${out.length} projects.`)
      }
      say('Done. Check your Downloads folder.')
    } catch (e) {
      say(`Stopped: ${e.message}`)
    } finally {
      running = false
    }
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.kind === 'run') void run({ chats: !!msg.chats, projects: !!msg.projects })
  })
})()
