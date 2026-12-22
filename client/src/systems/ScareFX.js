// Korku olaylarının görsel/işitsel tarafı: uzaktaki siluet, takipçi kopya (oyuncu taklidi), arkadan sesler,
// telsiz cızırtısı, ani korku vurguları (ölçülü).
import * as THREE from 'three';
import { GAME } from '@grim/shared';
import { createCharacter } from '../characters/CharacterFactory.js';
import { animatorFor } from '../characters/Animator.js';
import { audio } from '../audio/AudioEngine.js';

export class ScareFX {
  constructor(game) {
    this.g = game;
    this.active = [];
  }

  run(ev) {
    const g = this.g;
    const pos = (y = 1.5) => ({ x: ev.x, y: GAME.LEVEL_Y[ev.lvl ?? g.player.lvl] + y, z: ev.z });
    switch (ev.kind) {
      case 'flicker':
        g.world.flicker(ev.lamps, ev.dur);
        if (ev.lamps.length) audio.play('electric_buzz', { pos: pos(2.8), volume: 0.7 });
        break;
      case 'footsteps':
        for (let k = 0; k < 5; k++) audio.play('step_wood', { variant: k % 4, pos: { x: ev.x + Math.random() * 0.3, y: GAME.LEVEL_Y[ev.lvl], z: ev.z + k * 0.4 }, volume: 0.6, delay: k * 0.45 });
        break;
      case 'whisper':
        audio.play('whisper', { pos: pos(1.6), volume: 0.8, refDist: 0.8 });
        break;
      case 'knock':
        audio.play('knock', { pos: pos(1.2), volume: 0.9 });
        break;
      case 'radio':
        audio.play('radio_garble', { volume: 0.7 });
        g.hud.toast('Telsizden anlaşılmaz bir ses geliyor…', 'danger');
        break;
      case 'silhouette':
        this.spawnFigure(createCharacter('warden'), ev, 5.5, 11);
        break;
      case 'mimic': {
        const ch = createCharacter('human', ev.skin || 0);
        this.spawnFigure(ch, ev, 6, 10, ev.name);
        break;
      }
      case 'caught':
        audio.play('stinger', { volume: 1 });
        g.player.shake = 1.3;
        g.app.renderer.fx.state.fear = 1;
        break;
      default:
        break;
    }
  }

  spawnFigure(ch, ev, life, vanishDist, name) {
    const g = this.g;
    const an = animatorFor(ch);
    ch.root.position.set(ev.x, GAME.LEVEL_Y[ev.lvl], ev.z);
    const p = g.player;
    ch.root.rotation.y = Math.atan2(-(ev.x - p.x), -(ev.z - p.z)) + (name ? 0 : Math.PI);
    g.world.scene.add(ch.root);
    this.active.push({ ch, an, life, vanishDist, lvl: ev.lvl });
    void name;
  }

  update(dt) {
    const p = this.g.player;
    for (let k = this.active.length - 1; k >= 0; k--) {
      const a = this.active[k];
      a.life -= dt;
      a.an.update(dt, { speed: 0, anim: 'idle' });
      const d = Math.hypot(a.ch.root.position.x - p.x, a.ch.root.position.z - p.z);
      // bakınca ya da yaklaşınca kaybolur
      const look = Math.atan2(-(a.ch.root.position.x - p.x), -(a.ch.root.position.z - p.z));
      let diff = look - p.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const watched = Math.abs(diff) < 0.25;
      if (watched) a.watchT = (a.watchT || 0) + dt;
      if (a.life <= 0 || d < a.vanishDist || (a.watchT || 0) > 1.2 || a.lvl !== p.lvl) {
        a.ch.root.parent?.remove(a.ch.root);
        this.active.splice(k, 1);
        if (d < a.vanishDist + 2 && (a.watchT || 0) > 0.3) audio.play('whisper', { volume: 0.4 });
      }
    }
  }
}
