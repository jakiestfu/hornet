import { CharacterRuntime } from '../src/runtime'
const scope = globalThis as typeof globalThis & { hornetRemove?: () => void }
if (!scope.hornetRemove && !document.querySelector('hornet-character')) {
  const host = document.createElement('div')
  host.dataset.hornetExtension = ''
  host.dataset.silkProtect = ''
  const game = new CharacterRuntime(host)
  game.size = 0.8
  document.documentElement.append(host)
  let page: ReturnType<CharacterRuntime['playground']> | undefined
  scope.hornetRemove = () => {
    delete scope.hornetRemove
    page?.dispose()
    game.disconnectedCallback()
    host.remove()
  }
  try {
    game.connectedCallback()
    page = game.playground(document.body, true)
  } catch (error) {
    scope.hornetRemove()
    throw error
  }
}
