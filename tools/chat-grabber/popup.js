const st = document.getElementById('st')
chrome.runtime.onMessage.addListener((m) => { if (m && m.kind === 'progress') st.textContent = m.text })
document.getElementById('go').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (!tab || !/^https:\/\/claude\.ai\//.test(tab.url || '')) {
    st.textContent = 'Open claude.ai in this tab first.'
    return
  }
  const msg = { kind: 'run', chats: document.getElementById('chats').checked, projects: document.getElementById('projects').checked }
  try {
    await chrome.tabs.sendMessage(tab.id, msg)
    st.textContent = 'Started. You can leave this popup open.'
  } catch (e) {
    st.textContent = 'Reload the claude.ai tab once, then try again.'
  }
})
