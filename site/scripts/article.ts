import type { HornetCharacter } from '../../src/hornet'
import { bindReset } from './reset'

const game = document.querySelector<HornetCharacter>('hornet-character')!
game.size = 0.8
const article = game.playground(document.querySelector('main')!)
bindReset(game, document.querySelector<HTMLButtonElement>('#restore')!, () => article.restore())
