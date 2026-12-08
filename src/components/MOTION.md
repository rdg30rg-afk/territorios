# MOTION.md: living illustrations in this project

> Copy this file next to the project's art (for example `src/art/MOTION.md`) and fill in **Part 2** as you learn the project. Part 1 is the method and stays as it is. The `rossark-motion-skill` reads this file first, and Part 2 overrides the skill's defaults.

---

## Part 1. The method

**The goal:** anything drawn (a character, a plant, a flame, a street, a logo, a chart) feels alive and calm. Nothing teleports, nothing bounces, nothing shouts.

### Principles
1. **Never teleport:** interpolate everything; never swap drawings.
2. **Calm by default:** strong curves, no bouncy overshoot.
3. **Small amplitudes:** when unsure, halve it.
4. **Arcs and pivots:** each moving part is a layer rotating around its joint (stem base, hinge, neck, hook).
5. **Overlap and follow-through:** tips and trailing parts move later and further; give each part the same wave with a growing phase delay.
6. **Variety without chaos:**
   - repeated items get a seeded phase, speed and size;
   - nothing moves in sync, and there's no random value per frame.
7. **One main action per scene, plus two or three idle loops.** Side things stay quiet.
8. **Opacity only to appear or disappear.**
9. **The layout never moves:** motion lives inside the drawing.
10. **Reduced motion:** loops freeze on a good frame 0, and one-shots show their final frame.
11. **Nothing runs unseen:** pause off screen, when hidden and in the background.
12. **Enough frames:** anything under ~100 ms flickers at 30 fps; render and export at 60 when you can. Blinks close in ~110 ms and reopen in ~190 ms.
13. **Interface rules:**
    - frequency decides how much (often seen = barely moves; rare moments get the delight);
    - every motion has a purpose;
    - shared elements travel, never teleport;
    - interface moves stay under 300 ms;
    - exits are faster than entrances;
    - nothing appears from scale 0;
    - interruptions continue from the current value.

### The engine
- **Clocks:** a loop clock for idle life, a one-shot clock for a scene that tells an action. One per character, group or scene.
- **Tracks:** keyframes `[ms, value, 'out'?]` read with `track(t, keys)`. The last key equals the first. `track` stops at every key, so use it for one move (a blink, a lid). For acting (a chain of poses), use `flow(t, keys)`, which passes through the keys without stopping and never overshoots.
- **Helpers:**
  - `wave` (−1 to 1), for sway and breathing;
  - `loop` (0 to 1), for drift and falling;
  - `bell`, to fade in and out;
  - `seg`, for one beat of a one-shot;
  - `seeded(i)`, for per-item variety.
- **Curves:**
  - travel uses ease-in-out `(0.77, 0, 0.175, 1)`;
  - open and arrive use ease-out `(0.23, 1, 0.32, 1)`;
  - leaving uses ease-in;
  - endless loops are linear.

### Quick recipes
| Subject | Recipe |
|---|---|
| Character | breathing 1–2 units over 3–5 s; a blink every 3–4 s; pupils glide; head tilt 3–6° |
| Waiting to be tapped | a jiggle every ~270 ms: squash 2%, widen 2%, the bulge trading sides |
| Floating figure | rises in from 30% of its height below, drifts 5% down and up, leaves rising |
| Tail, hair, ears | rotation around the root, phase delayed along the chain, 4–10° |
| Plant | sway 1.5–4° around the base over 3–6 s; leaves on seeded phases |
| Cloth, flag | a wave that travels along the length, growing away from the fixed edge |
| Fire | a lean of 2–4° and a 3–6% stretch on two waves of different periods |
| Smoke, steam | rises 8–14 units and fades in and out with `bell` |
| Water | ripples grow and fade; floating things bob 1–2 units and rock 2° |
| Rain, snow | seeded `loop`s; snow sways sideways |
| Sky | clouds drift over 20–60 s with parallax; sun rays take 30–60 s per turn |
| Lights | a glow of 2–5% over 2–4 s; stars twinkle at seeded times |
| Machines | gears turn linearly by ratio; a clock hand steps with ease-out |
| Phone | ±3° bursts, then a pause |
| Icon, logo | plays once on appear, then rests |
| Chart | a one-shot draw-on, with bars staggered 40–80 ms |

### Acting (a whole character)
- **Every channel:** key pose (`flow`) + idle (`wave`s, never off while on stage) + follow-through (the parent read 90–140 ms earlier) + accents (a `wave` inside a `seg` window).
- **Arms:** an upper arm and a forearm share a round elbow; the forearm points at shoulder angle + elbow bend.
- **Head turns:** slide the face toward the turn (eyes 10, nose 13 in a 100-wide head) and the ears the other way. Blink on the turn.
- **Weight:** the hips shift and carry the upper body, and the legs angle to keep the feet under it.
- **Landing:** hover, then fall with gravity and stretch; squash hard (0.8) on contact and keep the volume (`width = 1 / height^0.6`).
- **In the air:** limp feet (toes down, one knee folded, trading slowly). The shadow stays on the floor and scales with the height.
- **Props:** enter from off screen already moving and roll by distance / radius. The eyes follow them. A kick hits at the middle of the swing; the prop leaves as a throw, spinning, with a short squash.
- **Asymmetry:** the arms never mirror each other.
- **Camera:** a view from a little above is a whole build, not a tweak: the head is 40–50% of the height, the torso is short and narrower than the head, the legs are short, the feet are round from above, and the shadow is a wide oval with the feet in its lower half. Keep it in one `build` object. A flat view keeps a thin pill shadow.
- **Framing:** on a phone, as big as the screen allows, with the feet low.

### From a reference video
- Contact sheets at the full frame rate (`tools/sheet.sh`).
- Measure motion with numbers (`tools/track_edges.py`): a 2% jiggle or a 5% float doesn't show to the eye.
- Sample colors from pixels (`tools/sample_colors.py`).
- Go part by part: feet, shadow, hands, head.
- Compare proportions as ratios of one unit (head widths). "Stretched" means a ratio is far off.
- Compare your render with the reference at the same moments.
- Don't publish a copy of someone else's art.

### Performance
- Everything is a function of one clock's time.
- Draw many items in one SVG or `Canvas`.
- Reset repeating animations to 0 before starting, and cancel them on cleanup.
- Declare curves at the top of the module.

### Workflow
1. Read Part 2 and the art file's header comments.
2. List what could live in the drawing.
3. Pick one main action and two or three idle loops.
4. Split the art into layers at their pivots.
5. Put the numbers in tokens.
6. Check frame 0, the final frames and the loop seams. For a character, look at a contact sheet of every 4th frame of your own render.
7. Run the checks.
8. Hand off: what moves, and what hasn't been seen on a real device.

---

## Part 2. This project

### Where the code is
- **Platform:** web (React + SVG, sin librerías de animación). Un `requestAnimationFrame` por pin escribe atributos del SVG por referencia; React no vuelve a dibujar en cada cuadro.
- **Motion engine:** `src/lib/movimiento.ts`. Es el motor de la skill con los nombres de la casa: `pista` = `track`, `fluye` = `flow`, `tramo` = `seg`, `onda` = `wave`, `campana` = `bell`, `sembrado` = `seeded`; curvas `VIAJA` (ir y volver) y `LLEGA` (llegar).
- **Coreografía:** `src/lib/pinVivo.ts`. Cuentas puras: `poseDelPin({ t, entero, gesto, g, primera, despierto })` devuelve una `PoseViva`. Reposo (vuelta de `VUELTA` = 9 s) más un gesto de una sola vez: `saluda`, `festeja`, `asoma`, `niega`.
- **Rig:** `src/components/PinCompanero.tsx`. Grilla de 1024: centro de la cabeza (512, 400), radio 250, punta (512, 800), que es el pivote del balanceo y del aplastarse. Ojos en (420, 418) y (604, 418); el bolso cuelga de (640, 652); la mano que saluda sale de atrás de la cabeza en (709, 246).
- **Capas que se mueven:** cuerpo entero, cara (se corre para girar la cabeza), cada ojo y su brillo, cachetes, boca (se redibuja el trazo), bolso, mano, sombra del piso.
- **Dónde se usa cada gesto:** entrada (`LoginPage.tsx`: saluda; `niega` si falla el ingreso; cierra los ojos mientras se escribe la contraseña), registro (asoma en cada pregunta, `niega` ante un error, se tapa los ojos con las manos en la contraseña, festeja al final), bienvenida (`Bienvenida.tsx`: saluda y asoma) y cierre de la guía (`GuiaPin.tsx`: festeja).
- **Lo que anima el CSS** (una sola vez, al aparecer): las chispas se dibujan y las manos se agarran de la tarjeta (`src/styles/bienvenida.css`); las manos suben a taparle los ojos (`src/styles/entrada.css`).

### The owner's rules
- «Sería muy piola que animes al muñequito para que haga movimientos, para que haga algunos gestos» (7-dic-2026). Gestos con motivo, no adorno: cada uno responde a algo que pasó en la pantalla.
- De su criterio de diseño (`CRITERIO.md`): «Contar por transformación: el mismo objeto cambia de estado en lugar de cortar». Por eso los anteojos se cambian con el pin agachado y la cara de «uy» se arma sobre la misma cara.
- Vista del hermano: letra de 16 px o más, botones de 56 px o más, y el color nunca solo. El movimiento no reemplaza a ningún texto ni aviso: el error se sigue diciendo con palabras.
- El pin es un personaje con volumen (luz, brillo), no un icono plano.

### Rig limits
- No tiene brazos ni piernas: salta, se aplasta y se estira sobre la punta. La única mano del pin entero es la que saluda; las dos manos del que asoma son elementos de la página (`ManoDelPin`), no del SVG.
- Los ojos se cierran achicando el alto (no hay párpado dibujado). Con anteojos, el marco no se mueve con los ojos.
- El que asoma (`pose="asoma"`) se recorta con la tarjeta de adelante: para esconderse se hunde (`hundido`), no se desvanece.
- La mirada fija que se pasa por `mirada` se suma a la del reposo; no pasar valores grandes.

### How changes are checked
- `npx tsc -b`, `npm run lint`, `LC_ALL=C npm test` (los tests de `tests/pin-vivo.test.mjs` prueban que nada salta de un cuadro al otro, que la vuelta cierra, que cada gesto termina sin dejar rastro y que se respeta «reducir movimiento») y `npm run build`.
- A la vista: servidor de la simulación en `/login`, a 375 px. Entrada, los cuatro pasos del registro **sin apretar «Crear mi cuenta»** (la base es la de producción) y la pantalla final con `sessionStorage['entrada:fin']`.
- Para filmar con Chrome sin ventana hay que pedirle `prefers-reduced-motion: no-preference` (arranca en «reducir») y activar la emulación de foco; si se filma en cámara lenta, el reloj de `requestAnimationFrame` hay que atarlo a `performance.now()`.
- Falta verlo en un teléfono de verdad (iPhone y un Android lento).
