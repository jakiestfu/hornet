// Source paths relative to assets/audio. The importer, packer and player use
// the same list. A compressed build can change the extension without changing IDs.
export const soundFiles = {
  land: 'hornet_land_moss.wav',
  hardLand: 'hornet_land_hard_new.wav',
  jump: 'hornet_jump_ss.wav',
  doubleJump: 'hornet_double_jump.wav',
  wallJump: 'hornet_wall_jump_kickoff_1.wav',
  dash: 'hero_dash.wav',
  sprint: 'hornet_silk_sprint_start_burst.wav',
  glide: 'hornet_umbrella_floating_loop.wav',
  clawline: 'hornet_needle_dash.wav',
  clawlineHit: 'sword_terrain_temp.wav',
  soarStart: 'hornet_superjump_pt_1_into_position.wav',
  soarCharge: 'hornet_superjump_pt_2_charge_2d.wav',
  soarThrow: 'hornet_superjump_pt_4_throw.wav',
  soarHit: 'hornet_superjump_pt_5_needle_impact_2d.wav',
  soarDistant: 'hornet_superjump_pt_5_needle_impact_2d_distant.wav',
  soarFlight: 'hornet_flying_through_air_fast_loop.wav',
  soarAntic: 'hornet_superjump_pt_6_hornet_jump_antic.wav',
  soarLaunch: 'hornet_superjump_pt_7_hornet_jump_big_2d.wav',
  slash: 'hornet_sword_1.wav',
  alternate: 'hornet_sword_2.wav',
  dive: 'hornet_sword_3.wav',
  up: 'hornet_sword_4.wav',
  crush: 'coral_wall_damage_2.wav',
  bind: 'hornet_bind.wav',
  bindStart: 'hornet_bind_pt_1.wav',
  bindBurst: 'hornet_bind_pt_2.wav',
  bindLoop: 'hornet_bind_loop.wav',
  bindCloak: 'hornet_cloak_swish_for_umbrella_quest_fin.wav',
  bindNeedles: 'hornet_tool_quickbind_needles.wav',
  taunt: 'hornet_taunt.wav',
  tauntSilk: 'hornet_taunt_silk.wav',
  tauntSword: 'sword_5.wav',
}

export const stepFiles = {
  walk: 'step_walk.wav',
  run: 'step_run.wav',
  sprint: 'step_sprint.wav',
  climb: 'step_climb.wav',
  slide: 'step_slide.wav',
}

const series = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, i) => prefix + (i + 1) + '.wav')

export const soundGroups = {
  bind: series('bind', 4),
  tink: series('tink_option_0', 8).slice(3),
  hard: series('hornet_footstep_hard_0', 8),
  silkSteps: series('hornet_silk_sprint_overlay_', 8),
  scramble: series('hornet_wall_scramble_', 3),
  attack: series('a', 23).filter((_, i) => ![14, 15, 16, 18, 21, 22].includes(i + 1)),
  heavy: [14, 15, 16, 18, 21, 22, 24].map((n) => 'a' + n + '.wav'),
  grunt: series('g', 30),
  taunt: series('t', 4),
  cloak: series('hornet_run_start_', 6),
}

export function basename(name: string) {
  return name
    .split(/[\\/]/)
    .at(-1)!
    .toLowerCase()
    .replace(/ +/g, '_')
    .replace(/\.(wav|mp3|ogg|m4a)$/, '')
}
function mapFiles<K extends string, P, T>(files: Record<K, P>, convert: (value: P) => T) {
  return Object.fromEntries(
    Object.entries<P>(files).map(([id, path]) => [id, convert(path)]),
  ) as Record<K, T>
}

export const cue = mapFiles(soundFiles, basename)
export const steps = mapFiles(stepFiles, basename)
export const voices = mapFiles(soundGroups, (paths) => paths.map(basename))
const accepted = new Set([
  ...Object.values(cue),
  ...Object.values(steps),
  ...Object.values(voices).flat(),
])
export const firstBatch = new Set([
  cue.slash,
  cue.alternate,
  cue.dive,
  cue.up,
  cue.crush,
  cue.land,
  ...voices.tink,
])
export function soundName(name: string) {
  const suffix = name.match(/\.(wav|mp3|ogg|m4a)$/i)
  const key = basename(name)
  return suffix && accepted.has(key) ? key + suffix[0].toLowerCase() : null
}
