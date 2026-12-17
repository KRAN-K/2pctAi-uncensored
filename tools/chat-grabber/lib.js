// Pure helpers: they turn what claude.ai returns into the shape of Claude's own
// export (conversations.json and projects.json), which the 2%Ai importer reads.
;(function (root) {
  function blockText(content) {
    if (!Array.isArray(content)) return ''
    return content
      .filter((b) => b && b.type === 'text' && typeof b.text === 'string')
      .map((b) => b.text)
      .join('\n')
  }

  function toExportConversation(c) {
    const messages = Array.isArray(c.chat_messages) ? c.chat_messages : []
    return {
      uuid: c.uuid,
      name: c.name || '',
      created_at: c.created_at,
      updated_at: c.updated_at,
      chat_messages: messages.map((m) => ({
        uuid: m.uuid,
        sender: m.sender === 'human' ? 'human' : 'assistant',
        created_at: m.created_at,
        text: (typeof m.text === 'string' && m.text) || blockText(m.content),
        content: Array.isArray(m.content) ? m.content : [],
        attachments: Array.isArray(m.attachments)
          ? m.attachments.map((a) => ({ file_name: a.file_name, file_type: a.file_type, extracted_content: a.extracted_content }))
          : [],
      })),
    }
  }

  function toExportProject(p, docs) {
    return {
      uuid: p.uuid,
      name: p.name || '',
      description: p.description || '',
      prompt_template: p.prompt_template || '',
      created_at: p.created_at,
      updated_at: p.updated_at,
      docs: (Array.isArray(docs) ? docs : []).map((d) => ({
        filename: d.file_name || d.filename || 'untitled',
        content: typeof d.content === 'string' ? d.content : '',
      })),
    }
  }

  /** The organisation a person chats in: the first one that lists chat among its capabilities, else the first. */
  function pickOrg(orgs) {
    if (!Array.isArray(orgs) || orgs.length === 0) return null
    const chat = orgs.find((o) => Array.isArray(o.capabilities) && o.capabilities.includes('chat'))
    return (chat || orgs[0]).uuid || null
  }

  /** Pages of a list: stops when a page brings nothing new, so an ignored offset cannot loop. */
  async function listAll(fetchPage, pageSize) {
    const seen = new Map()
    for (let offset = 0; offset < 100000; offset += pageSize) {
      const page = await fetchPage(offset, pageSize)
      if (!Array.isArray(page) || page.length === 0) break
      let fresh = 0
      for (const item of page) {
        if (item && item.uuid && !seen.has(item.uuid)) {
          seen.set(item.uuid, item)
          fresh += 1
        }
      }
      if (fresh === 0 || page.length < pageSize) break
    }
    return [...seen.values()]
  }

  const api = { blockText, toExportConversation, toExportProject, pickOrg, listAll }
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else root.GrabberLib = api
})(typeof self !== 'undefined' ? self : this)
