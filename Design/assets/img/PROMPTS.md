# Промпты генерации картинок

Все изображения в этой папке сделаны GPT-субагентом: два запуска `codex exec` со встроенным инструментом `image_gen`, фон прозрачный. После генерации картинки только обрезаны по краям, уменьшены и переведены в WebP.

Ниже — оба промпта дословно.

## Набор 1: крупные композиции

```text
You are an image-generation subagent. Use ONLY the built-in image_gen tool (never the CLI fallback, never code-drawn art). Generate each image listed below with its own image_gen call, then copy each result into the current working directory under the exact file name given. Do not create or modify any other files. When done, list the saved files.

ART DIRECTION (applies to every image, keep it consistent across the whole set):
Contemporary editorial studio still-life photography of real, tactile, handmade-looking objects. Hard directional key light from the upper left, crisp specular highlights, rich shading on the objects. Saturated candy colours (cobalt blue #2B3BFF, marigold #FFB800, hot pink #FF5AA5, jade #00B37A, tomato red #FF4D2E, violet #6E2CF2, lime #CBF53B), no pastel, no washed-out tones. Slightly glossy materials: enamel paint, rubber, ceramic, brass, paper.
Signature motif in every image: one continuous, thick, round BRAIDED CORD (like a chunky climbing rope, clearly visible diagonal braid texture) with small polished brass aglets at its ends, looped, wrapped or knotted around the objects.
TRANSPARENT background (real alpha channel). No floor, no backdrop, no cast shadow outside the objects. The whole composition sits inside the frame with a small even margin, nothing cropped. No text, no letters, no numbers, no logos, no watermarks, no people.

IMAGES:
1) saltbox.png (square): A small painted wooden model of a tall seaside guesthouse (white clapboard, tomato-red pitched roof, marigold front door, round windows), beside a large old brass room key on a round hot-pink enamel key fob and a smooth striped beach pebble. Cord: cobalt blue with thin white flecks, looped twice around the house and knotted to the key.
2) proof.png (square): Fresh bakery still life: two glossy golden croissants, a dark scored rye loaf, a few blank paper order tickets held by a jade-green wooden peg. Cord: marigold yellow braided with tomato red, weaving between loaf and croissants like a delivery route, tickets threaded on it.
3) lowtide.png (square): A miniature glossy surfboard with cobalt and lime stripes standing at a slight angle, a spiral seashell, a round brass tide clock with a plain unmarked dial and one hand, a small tomato-red diving mask. Cord: cobalt blue with white flecks, wrapped around the surfboard like a surf leash and coiled at its base.
4) grownups.png (square): A pair of thick tomato-red acetate reading glasses, a sharpened marigold pencil with a pink eraser and a round brass magnifying glass resting on a neat, tidy flat coil of cord. Cord: lime green with white flecks. Orderly, careful, calm.
5) handover.png (square): An open square violet gift box holding a ring of three old-style brass keys, a small cobalt cloth-bound notebook with a blank cover, and a tiny marigold enamel memory drive. Cord: cobalt blue braided with violet, tied around the box into a big generous bow.
6) tincan.png (landscape 3:2): A tin-can telephone: two shiny food cans, one painted tomato red and one painted hot pink, far apart at the left and right and tilted toward each other, connected by the cord, which makes one big playful loop in the middle. Cord: marigold yellow braided with tomato red.
```

## Набор 2: маленькие предметы для выбора «узла»

```text
You are an image-generation subagent. Use ONLY the built-in image_gen tool (never the CLI fallback, never code-drawn art). Generate each image listed below with its own image_gen call, then copy each result into the current working directory under the exact file name given. Do not create or modify any other files. When done, list the saved files.

ART DIRECTION (applies to every image, keep it consistent across the whole set):
Contemporary editorial studio still-life photography of real, tactile, handmade-looking objects. Hard directional key light from the upper left, crisp specular highlights, rich shading on the objects. Saturated candy colours (cobalt blue #2B3BFF, marigold #FFB800, hot pink #FF5AA5, jade #00B37A, tomato red #FF4D2E, violet #6E2CF2, lime #CBF53B), no pastel, no washed-out tones. Slightly glossy materials: enamel paint, rubber, ceramic, brass, paper.
Signature motif in every image: one continuous, thick, round BRAIDED CORD (like a chunky climbing rope, clearly visible diagonal braid texture) with small polished brass aglets at its ends, looped, wrapped or knotted around the objects.
TRANSPARENT background (real alpha channel). No floor, no backdrop, no cast shadow outside the objects. The whole composition sits inside the frame with a small even margin, nothing cropped. No text, no letters, no numbers, no logos, no watermarks, no people.

IMAGES:
These six are small interface objects shown at about 240px, so keep each composition simple, chunky and readable, centered, filling the frame. In all six the cord is cobalt blue with thin white flecks. All square.
1) knot-orders.png: A chunky jade-green mobile phone with a blank dark screen and a few blank folded paper order slips, tied together by the cord.
2) knot-oldsite.png: A small beige early-2000s CRT computer monitor with a blank dim screen and one blank curled sticky note, the cord tangled around it.
3) knot-napkin.png: A crumpled white paper napkin with a simple abstract pencil doodle, a short chewed marigold pencil, the cord looping around both.
4) knot-plugs.png: Two chunky toy-like electrical plugs, one tomato red and one hot pink, facing each other but obviously not matching, their cords (the braided cord) twisted into one knot between them.
5) knot-door.png: A small miniature hot-pink panelled door in its own frame with a brass handle and big keyhole, standing alone, the cord threaded through the keyhole.
6) knot-stamp.png: An old-fashioned violet rubber hand stamp with a wooden knob and a brass service bell, joined by the cord wound in a neat repeating coil.
```
