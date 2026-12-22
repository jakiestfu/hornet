import type { HornetCharacter } from '../../src/hornet'
import { bindReset } from './reset'

const game = document.createElement('hornet-character') as HornetCharacter
game.size = 0.8
document.body.append(game)
const article = game.playground(document.querySelector('main')!)
bindReset(game, document.querySelector<HTMLButtonElement>('#restore')!, () => article.restore())
