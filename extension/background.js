// No persistent site access. Only the top frame of the clicked tab is touched.
const api = globalThis.browser ?? chrome
const pending = new Set()
async function toggle(tab) {
  const id = tab.id
  if (id == null || pending.has(id)) return
  pending.add(id)
  try {
    const target = { tabId: id }
    const [check] = await api.scripting.executeScript({
      target,
      func: () => {
        if (globalThis.hornetRemove) {
          globalThis.hornetRemove()
          return 'removed'
        }
        return document.querySelector('hornet-character') ? 'embedded' : 'mount'
      },
    })
    if (check.result === 'mount')
      await api.scripting.executeScript({ target, files: ['hornet.js'] })
    await api.action.setBadgeText({ tabId: id, text: '' })
    await api.action.setTitle({
      tabId: id,
      title: check.result === 'embedded' ? 'Hornet is already on this page' : 'Toggle Hornet',
    })
  } catch (error) {
    console.warn('Cannot start Hornet on this page', error)
    await api.action.setBadgeText({ tabId: id, text: '!' })
    await api.action.setTitle({
      tabId: id,
      title: 'Hornet cannot run here. Try a regular webpage.',
    })
  } finally {
    pending.delete(id)
  }
}
api.action.onClicked.addListener(toggle)
