// The first box of cards. Each one is complete: art, rules and sounds, all from the text below.
export const GAMES = [
{
  id: 'long-dog', inks: ['#ff5a36', '#ffd93b'], how: 'Arrows to turn. Eat bones. Don’t bite yourself.',
  source: `title "Long Dog"
sprite head "XX...XX. XXXXXXX. X.XXX.X. XXXXXXX. XXX.XXX. .XXXXX.. ..XXX... ........"
sprite body ".XXXXX.. XXXXXXX. XXXXXXX. XXXXXXX. XXXXXXX. XXXXXXX. .XXXXX.. ........"
sprite bone "XX...XX. XXX.XXX. .XXXXX.. ..XXX... .XXXXX.. XXX.XXX. XX...XX. ........"
list bx[256]
list by[256]
var x, y, dx, dy, nx, ny, size, fx, fy, k, wag

def place() { fx = flr(rnd(16))  fy = 1 + flr(rnd(15)) }

start {
  x = 4  y = 8  dx = 1  dy = 0  nx = 1  ny = 0  size = 3
  for k = 0 to 255 { bx[k] = -9  by[k] = 0 }
  place()
}

frame {
  if left and dx == 0  { nx = -1  ny = 0 }
  if right and dx == 0 { nx = 1   ny = 0 }
  if up and dy == 0    { nx = 0   ny = -1 }
  if down and dy == 0  { nx = 0   ny = 1 }

  if time % max(3, 7 - flr(size / 9)) == 0 {
    for k = size to 1 step -1 { bx[k] = bx[k - 1]  by[k] = by[k - 1] }
    bx[0] = x  by[0] = y
    dx = nx  dy = ny
    x = (x + dx) % 16
    y = 1 + (y - 1 + dy) % 15
    for k = 0 to size - 1 { if bx[k] == x and by[k] == y { noise 20  shake 6  over } }
    if x == fx and y == fy { size += 2  score += 1  beep 60 + score, 5  place()  wag = 9 }
  }

  cls green
  for k = 0 to 127 { if (k + flr(k / 16)) % 2 { rect (k % 16) * 8, 8 + flr(k / 16) * 16, 8, 8, teal } }
  spr bone, fx * 8, fy * 8 + sin(time * 12), white
  for k = size - 1 to 0 step -1 { spr body, bx[k] * 8, by[k] * 8, orange }
  spr head, x * 8, y * 8 - (wag > 0), orange
  if wag { wag -= 1 }
  dot x * 8 + 1, y * 8 + 2, ink  dot x * 8 + 5, y * 8 + 2, ink  dot x * 8 + 3, y * 8 + 4, ink
  rect 0, 0, 128, 8, ink
  text "BONES", 2, 2, silver  num score, 26, 2, yellow
}
`,
},
{
  id: 'night-drive', inks: ['#2b3fd6', '#ff48b0'], how: 'Steer. Hold fire to go faster. Stay on the road.',
  source: `title "Night Drive"
sprite tail "........ ..XXXXXX .XXXXXXX XXXXXXXX XXXXXXXX XXXXXXXX .XX..... .XX....."
sprite roof "........ ........ ........ ....XXXX ...XXXXX ..XXXXXX ..XX.... .XXX...."
sprite pine "...XX... ..XXXX.. ..XXXX.. .XXXXXX. .XXXXXX. XXXXXXXX ...XX... ...XX..."
var pos, speed, x, curve, bend, y, d, w, mid, k, fuel, z, lane, s, stripe
list car[3]
list side[3]

start {
  pos = 0  speed = 1  x = 0  curve = 0  fuel = 900
  for k = 0 to 2 { car[k] = 60 + k * 50  side[k] = rnd(1.4) - 0.7 }
}

frame {
  if fire { speed = min(speed + 0.02, 2.8) } else { speed = max(speed - 0.04, 1.2) }
  if left { x -= 0.035 }
  if right { x += 0.035 }
  bend = sin(pos / 9) * 1.2 + sin(pos / 23)
  curve += (bend - curve) * 0.05
  x -= curve * speed * 0.009
  if abs(x) > 1 { speed = max(speed * 0.93, 0.5)  shake 2  if time % 4 == 0 { noise 2 } }
  pos += speed / 3
  score = flr(pos)
  fuel -= 1
  if time % 3 == 0 { beep 14 + speed * 7, 2 }

  cls indigo
  circ 96, 22, 9, peach  circ 92, 20, 8, indigo
  for k = 0 to 12 { rect k * 11 - (pos * curve / 3 + k) % 11, 44 - 9 * abs(sin(k * 47)), 9, 24, ink }
  for k = 0 to 9 { dot (k * 37) % 128, (k * 23) % 32, white }

  for y = 50 to 127 {
    d = 60 / (y - 47)
    mid = 64 + curve * d * d * 1.3 - x * (y - 46) * 0.7
    w = (y - 46) * 0.75
    stripe = (pos + d * 2) % 4 < 2
    rect 0, y, 128, 1, ink + stripe
    rect mid - w * 1.12, y, w * 2.24, 1, red - stripe
    rect mid - w, y, w * 2, 1, slate
    if stripe { rect mid - w / 40, y, w / 20 + 1, 1, yellow }
  }

  for k = 0 to 2 {
    car[k] -= speed / 3 - 0.18
    z = car[k]
    if z < 1.6 {
      if abs(side[k] - x) < 0.3 { noise 25  shake 10  over }
      car[k] = 90 + rnd(60)  side[k] = rnd(1.4) - 0.7  fuel = min(fuel + 70, 900)  beep 72, 4
    }
    if z < 60 {
      y = 47 + 120 / z
      if y < 128 {
        s = z / 2
        mid = 64 + curve * s * s * 1.3 + (side[k] - x) * 84 / z
        w = 26 / z
        rect mid - w, y - w * 1.1, w * 2, w, purple
        rect mid - w * 0.7, y - w * 1.7, w * 1.4, w * 0.7, indigo
        rect mid - w, y - w * 0.8, w / 2, w / 3, red  rect mid + w / 2, y - w * 0.8, w / 2, w / 3, red
      }
    }
  }
  k = 112 + sin(time * 40) * speed / 3
  spr roof, 56, k - 6, cyan  spr roof, 64, k - 6, -cyan
  spr tail, 56, k, white     spr tail, 64, k, -white
  rect 58, k + 3, 4, 2, red  rect 66, k + 3, 4, 2, red
  num score, 3, 3, white  text "M", 21, 3, grey
  rect 90, 3, 35, 4, ink  rect 90, 3, fuel / 26, 4, lime - (fuel < 250) * 3
  if fuel < 1 { beep 30, 30  over }
}
`,
},
{
  id: 'soft-landing', inks: ['#00838a', '#ffb800'], how: 'Fire is your engine. Touch down gently on the pad.',
  source: `title "Soft Landing"
sprite ship "...XX... ..XXXX.. .XX..XX. .XX..XX. .XXXXXX. XXXXXXXX X.X..X.X X......X"
var x, y, vx, vy, fuel, pad, wide, k, calm, h, level, g
list land[17]

def ground(at) {
  at = at % 128
  if at >= pad and at <= pad + wide { return land[flr(pad / 8)] }
  k = flr(at / 8)
  return land[k] + (land[k + 1] - land[k]) * (at % 8) / 8
}

def plan() {
  level += 1
  wide = max(24 - level * 2, 10)
  pad = 8 * flr(1 + rnd(12))
  for k = 0 to 16 { land[k] = 92 + rnd(28) - (k % 5 == 0) * 14 }
  land[16] = land[0]
  x = 60  y = 10  vx = rnd(1) - 0.5  vy = 0  fuel = 100  calm = 0
}

start { level = 0  score = 0  plan() }

frame {
  cls ink
  for k = 0 to 24 { dot (k * 53) % 128, (k * 31) % 90, slate + k % 3 }
  circ 20, 22, 10, indigo  circ 17, 19, 3, blue

  if calm == 0 {
    g = 0.014 + level * 0.001
    vy += g
    if fuel > 0 {
      if fire  { vy -= 0.045  fuel -= 0.3  circ x + 4 + rnd(2) - 1, y + 10 + rnd(4), 2, yellow  circ x + 4, y + 9, 1, white  if time % 2 { noise 1 } }
      if left  { vx -= 0.015  fuel -= 0.1  dot x + 9, y + 4, white }
      if right { vx += 0.015  fuel -= 0.1  dot x - 2, y + 4, white }
    }
    x = (x + vx) % 128  y = max(y + vy, 0)
    if y + 8 >= min(ground(x + 1), ground(x + 6)) {
      if x + 1 >= pad and x + 6 <= pad + wide and vy < 0.55 and abs(vx) < 0.4 {
        calm = 1  score += 50 + flr(fuel)
        beep 60, 6  beep 67, 12
      } else { noise 30  shake 9  over }
    }
  } else {
    calm += 1
    if calm % 8 == 0 { beep 60 + calm / 4, 4 }
    if calm > 50 { plan() }
  }

  for g = 0 to 127 { h = ground(g)  rect g, h, 1, 128 - h, slate  rect g, h, 1, 1 + g % 2, silver }
  h = land[flr(pad / 8)]
  rect pad, h, wide + 1, 3, yellow
  rect pad, h - 5, 1, 5, red  rect pad + wide, h - 5, 1, 5, red
  if time % 20 < 10 { dot pad, h - 6, white  dot pad + wide, h - 6, white }
  spr ship, x, y, silver
  rect x + 3, y + 2, 2, 2, cyan

  num score, 3, 3, white
  rect 88, 3, 37, 4, slate  rect 88, 3, fuel * 0.37, 4, lime
  k = flr(abs(vy) * 40)
  rect 124, 12, 2, min(k, 40), lime - (vy > 0.55) * 3
}
`,
},
{
  id: 'swarm', inks: ['#a455e0', '#ffe14a'], how: 'Move with the arrows. Hold fire. They speed up.',
  source: `title "Swarm"
sprite bugA "..X..X.. ...XX... .XXXXXX. XX.XX.XX XXXXXXXX X.XXXX.X X.X..X.X ..X..X.."
sprite bugB "X..XX..X .XXXXXX. XX.XX.XX XXXXXXXX ..XXXX.. .X.XX.X. X......X .X....X."
sprite jet  "...XX... ...XX... ..XXXX.. ..XXXX.. .XXXXXX. XXXXXXXX XX.XX.XX X..XX..X"
list live[32]
list sx[6]
list sy[6]
list ex[8]
list ey[8]
var x, cool, n, k, j, bx, by, wave, drift, drop, left0, boom, bt, lives, safe, hitx

def fill() { wave += 1  for k = 0 to 31 { live[k] = 1 }  left0 = 32  drop = 0 }

start {
  x = 60  wave = 0  lives = 3  safe = 40
  for k = 0 to 5 { sy[k] = -9 }
  for k = 0 to 7 { ey[k] = 200 }
  fill()
}

frame {
  cls ink
  for k = 0 to 30 { dot (k * 47) % 128, (k * 29 + time * (1 + k % 3) / 2) % 128, slate + k % 3 }
  if left { x = max(x - 2, 0) }
  if right { x = min(x + 2, 120) }
  if cool { cool -= 1 }
  if fire and cool == 0 {
    for k = 0 to 5 { if sy[k] < 0 and cool == 0 { sx[k] = x + 3  sy[k] = 112  cool = 7  beep 84, 2 } }
  }
  drift = sin(time * (1.5 + wave / 4)) * 14
  drop += 0.012 * wave + (32 - left0) * 0.0004

  for k = 0 to 31 {
    if live[k] {
      bx = 14 + (k % 8) * 13 + drift
      by = 14 + flr(k / 8) * 11 + drop + sin(time * 6 + k * 40) * 2
      spr (time / 8 + k) % 2, bx, by, red + flr(k / 8)
      for j = 0 to 5 {
        if abs(sx[j] - bx - 4) < 5 and abs(sy[j] - by - 3) < 6 { live[k] = 0  sy[j] = -9  left0 -= 1  score += 10 * wave  noise 4  boom = 6  hitx = bx  bt = by }
      }
      if by > 106 { shake 10  noise 30  over }
      if rnd(1) < 0.0002 + wave * 0.0001 { for j = 0 to 7 { if ey[j] > 128 and by > 0 { ey[j] = by + 8  ex[j] = bx + 4  by = -99 } } }
    }
  }
  if boom { circ hitx + 4, bt + 4, 8 - boom, yellow  boom -= 1 }
  for k = 0 to 5 { if sy[k] >= 0 { rect sx[k], sy[k], 2, 5, yellow  sy[k] -= 4 } }
  if safe { safe -= 1 }
  for k = 0 to 7 {
    if ey[k] <= 128 {
      rect ex[k], ey[k], 2, 3, peach  ey[k] += 1.2
      if safe == 0 and abs(ex[k] - x - 3) < 5 and abs(ey[k] - 118) < 5 {
        lives -= 1  safe = 60  shake 7  noise 18  ey[k] = 200
        if lives == 0 { over }
      }
    }
  }
  if safe % 6 < 3 { spr jet, x, 114, cyan  rect x + 3, 122, 2, 2 + time % 3, orange }
  if left0 == 0 { fill()  safe = 40  beep 72, 20 }
  num score, 3, 3, white
  for k = 1 to lives { rect 126 - k * 6, 3, 4, 4, cyan }
}
`,
},
{
  id: 'tower', inks: ['#ff3f6e', '#35b8d0'], how: 'One button. Drop each floor squarely on the last.',
  source: `title "Tower"
list lx[200]
list lw[200]
var n, x, w, dir, fast, cam, k, y, cut, fall, fx, fw, fc, streak, shine, c

start {
  n = 0  w = 60  x = 0  dir = 1  fast = 1.2  cam = 0  fall = 0  streak = 0
  lx[0] = 34  lw[0] = 60
}

frame {
  if hit {
    cut = x - lx[n]
    if abs(cut) >= w { noise 30  shake 9  over }
    else {
      if abs(cut) < 2.5 {
        x = lx[n]  streak += 1  shine = 8
        beep 60 + min(streak, 12) * 2, 8
        if streak > 2 { w = min(w + 4, 60)  x = max(x - 2, 0) }
      } else {
        streak = 0  noise 4  beep 48, 5
        fw = abs(cut)  fall = 1  fc = n
        if cut > 0 { fx = lx[n] + w } else { fx = x  x = lx[n] }
        w -= fw
      }
      n += 1  score = n
      lx[n] = x  lw[n] = w
      fast = min(1.2 + n * 0.045, 4)
      dir = -dir
      if dir > 0 { x = -w } else { x = 128 }
    }
  }
  x += dir * fast
  if x > 132 { dir = -1 }
  if x < -w - 4 { dir = 1 }
  cam += (max(n * 9 - 40, 0) - cam) * 0.12

  c = min(cam / 60, 5)
  cls blue + (c > 1) + (c > 3)
  for k = 0 to 6 { circ (k * 41 + time / 9) % 150 - 10, (k * 37 + cam / 2) % 160 - 20, 5 + k % 4, silver  circ (k * 41 + time / 9) % 150 - 3, (k * 37 + cam / 2) % 160 - 18, 4, white }
  if cam < 60 { rect 0, 116 + cam, 128, 20, green  for k = 0 to 15 { rect k * 9, 108 + cam - (k * 7) % 11, 7, 20, teal } }

  for k = max(0, n - 14) to n {
    y = 107 - k * 9 + cam
    rect lx[k], y, lw[k], 9, red + k % 3
    rect lx[k], y + 8, lw[k], 1, ink
    for c = 3 to lw[k] - 5 step 7 { rect lx[k] + c, y + 2, 3, 4, yellow - (c * k % 5 == 0) * 6 }
  }
  if shine { rect lx[n] - 1, 106 - n * 9 + cam, lw[n] + 2, 1, white  shine -= 1 }
  if fall { rect fx, 98 - fc * 9 + cam + fall * fall / 5, fw, 8, grey  fall += 1  if fall > 30 { fall = 0 } }
  y = 98 - n * 9 + cam
  rect x, y, w, 9, red + (n + 1) % 3
  rect x, y + 8, w, 1, ink
  line x + w / 2, 0, x + w / 2, y, ink
  num n, 60 - (n > 9) * 2, 6, white
  if n == 0 and time % 30 < 20 { text "PRESS TO DROP", 38, 60, white }
}
`,
},
{
  id: 'well', inks: ['#1f9e6e', '#ff8a2b'], how: 'Fall faster than the spikes. Fire slows you down. Land on bats.',
  source: `title "Well, Well"
sprite me "..XXXX.. ..X.X... ..XXXX.. .XXXXXX. X.XXXX.X ..XXXX.. ..X..X.. .XX..XX."
sprite spike "XXXXXXXX XXXXXXXX .XXXXXX. .XXXXXX. ..XXXX.. ..XXXX.. ...XX... ...XX..."
sprite bat "X......X XX.XX.XX XXXXXXXX .XX..XX. ..XXXX.. ...XX... ........ ........"
list gx[12]
list gy[12]
list tx[8]
list ty[8]
list kind[8]
var x, y, vx, vy, charge, k, depth, cam, w, hp, safe, combo, c

def gone(k) { ty[k] += 368  tx[k] = 14 + rnd(90)  kind[k] = rnd(3) > 1 }
def hurt() { hp -= 1  safe = 50  shake 7  noise 15  if hp == 0 { over } }

start {
  x = 60  y = 20  vx = 0  vy = 0  charge = 20  depth = 0  hp = 3  safe = 0  combo = 0  cam = 0
  for k = 0 to 11 { gy[k] = 70 + k * 30  gx[k] = 12 + rnd(68) }
  gx[0] = 48
  for k = 0 to 7 { ty[k] = 120 + k * 46  tx[k] = 14 + rnd(90)  kind[k] = k % 3 > 0 }
}

frame {
  if left { vx -= 0.35 }
  if right { vx += 0.35 }
  vx *= 0.86
  vy = min(vy + 0.14, 3.4)
  if fire and charge > 0 and vy > -1 {
    if time % 5 == 0 { vy = -0.9  charge -= 1  noise 2  shake 1.5 }
    rect x + 2, y - cam + 9, 1, 8 + rnd(9), yellow  rect x + 5, y - cam + 9, 1, 8 + rnd(9), yellow
  }
  x = min(max(x + vx, 9), 111)
  y += vy
  cam += max((y - 44 - cam) * 0.14, 0.25 + min(cam / 9000, 0.9))
  if y < cam + 5 { y = cam + 6  vy = 2.2  if safe == 0 { hurt() } }
  if safe { safe -= 1 }

  cls ink
  for k = 0 to 17 {
    c = (k * 8 - cam) % 144 - 8
    rect 0, c, 9 - (k * 5) % 3, 7, slate  rect 119 + (k * 7) % 3, c, 9, 7, slate
    dot 30 + (k * 29) % 70, (k * 17 - cam / 2) % 136, slate
  }

  for k = 0 to 11 {
    if gy[k] < cam - 10 { gy[k] += 360  gx[k] = 12 + rnd(68) }
    w = 26 - min(gy[k] / 400, 10)
    rect gx[k], gy[k] - cam, w, 5, green  rect gx[k], gy[k] - cam, w, 1, lime
    if vy > 0 and x + 6 > gx[k] and x + 2 < gx[k] + w and y + 8 >= gy[k] and y + 8 < gy[k] + 5 {
      y = gy[k] - 8
      if vy > 1 { beep 45, 3 }
      vy = 0  charge = 20  combo = 0
      if hit { vy = -2.6  beep 64, 4 }
    }
  }

  for k = 0 to 7 {
    if ty[k] < cam - 10 { gone(k) }
    if kind[k] {
      tx[k] += sgn(x - tx[k]) * 0.35
      spr bat, tx[k], ty[k] - cam + sin(time * 9 + k * 50) * 3, red + time / 6 % 2
    } else { circ tx[k] + 4, ty[k] - cam + 4, 2, yellow  dot tx[k] + 3, ty[k] - cam + 3, white }
    if abs(tx[k] - x) < 7 and abs(ty[k] - y) < 8 {
      if kind[k] == 0 { score += 25  beep 76, 5  gone(k) }
      else if vy > 0.4 and y < ty[k] - 2 { combo += 1  score += 10 * combo  vy = -2  charge = 20  beep 60 + combo * 3, 6  gone(k) }
      else if safe == 0 { hurt()  vy = -1.5 }
    }
  }
  if y > depth + 40 { depth += 40  score += 1 }
  for k = 0 to 13 { spr spike, 9 + k * 8, 0, silver }
  if safe % 6 < 3 { spr me, x, y - cam, white }
  for k = 1 to charge { rect 4, 124 - k * 3, 2, 2, yellow - (k < 6) * 2 }
  num score, 13, 11, white
  for k = 1 to hp { rect 118 - k * 6, 11, 4, 4, red }
}
`,
},
{
  id: 'brick-lane', inks: ['#e5322d', '#7fd1ff'], how: 'Keep the ball up. The edge of the bat sends it wider.',
  source: `title "Brick Lane"
list wall[60]
var x, px, py, vx, vy, k, bx, by, left0, lives, stuck, fast, level, glow, c, wide, gift, gx

def build() {
  left0 = 0  level += 1  stuck = 1  fast = 1.3 + level * 0.15
  for k = 0 to 59 {
    c = 1 + (k % 4 == level % 4)
    if level % 3 == 2 and (k + flr(k / 10)) % 2 { c = 0 }
    if level % 3 == 0 and abs(k % 10 - 4.5) > 1 + flr(k / 10) { c = 0 }
    wall[k] = c  left0 += c > 0
  }
}

def bounce(k) {
  wall[k] -= 1  noise 2  beep 58 + flr(k / 10) * 3, 3
  if wall[k] == 0 { left0 -= 1  score += 10 * level  if rnd(9) < 1 and gift < 1 { gift = by  gx = bx } }
}

start { level = 0  lives = 3  x = 52  wide = 24  gift = -99  build() }

frame {
  if left { x -= 2.6 }
  if right { x += 2.6 }
  x = min(max(x, 2), 126 - wide)
  if stuck {
    px = x + wide / 2  py = 113  vx = 0.6  vy = -1
    if hit { stuck = 0  beep 70, 4 }
  } else {
    px += vx * fast
    if px < 3 or px > 124 { vx = -vx  px = min(max(px, 3), 124)  beep 50, 2 }
    k = flr((px - 4) / 12) + 10 * flr((py - 18) / 6)
    if px > 4 and px < 124 and py >= 18 and py < 54 and wall[k] { bx = px  by = py  bounce(k)  vx = -vx  px += vx * fast }
    py += vy * fast
    if py < 11 { vy = abs(vy)  beep 50, 2 }
    k = flr((px - 4) / 12) + 10 * flr((py - 18) / 6)
    if px > 4 and px < 124 and py >= 18 and py < 54 and wall[k] { bx = px  by = py  bounce(k)  vy = -vy  py += vy * fast }
    if vy > 0 and py > 113 and py < 119 and px > x - 2 and px < x + wide + 2 {
      vy = -abs(vy)  vx = (px - x - wide / 2) / (wide * 0.42)  glow = 6  fast = min(fast + 0.03, 3)  beep 62, 3
    }
    if py > 130 { lives -= 1  stuck = 1  wide = 24  shake 6  noise 16  if lives == 0 { over } }
  }
  if left0 == 0 { build()  beep 72, 9  beep 79, 18 }

  cls ink
  for k = 0 to 15 { rect k * 8, 10, 7, 1, slate }
  rect 0, 10, 1, 118, slate  rect 127, 10, 1, 118, slate
  for k = 0 to 59 {
    if wall[k] {
      bx = 4 + (k % 10) * 12  by = 18 + flr(k / 10) * 6
      rect bx, by, 11, 5, red + flr(k / 10)
      if wall[k] > 1 { rect bx + 1, by + 1, 9, 3, silver }
    }
  }
  if gift > 0 {
    gift += 1  circ gx, gift, 3, lime  text "+", gx - 1, gift - 2, ink
    if gift > 112 and gift < 120 and gx > x and gx < x + wide { gift = -9  wide = min(wide + 8, 48)  beep 76, 8  score += 50 }
    if gift > 130 { gift = -9 }
  }
  if glow { glow -= 1 }
  rect x, 115, wide, 4, cyan - (glow > 0) * 7
  rect x, 115, 3, 4, white  rect x + wide - 3, 115, 3, 4, white
  circ px, py, 2, white
  num score, 3, 3, white
  for k = 1 to lives { circ 126 - k * 7, 5, 2, white }
  if stuck and time % 40 < 28 { text "FIRE TO SERVE", 38, 84, silver }
}
`,
},
{
  id: 'rock-bottom', inks: ['#7a4fd0', '#f7b32b'], how: 'Dig for gems, then find the door. Rocks fall.',
  source: `title "Rock Bottom"
sprite mole "..XXXX.. .XXXXXX. .X.XX.X. XXXXXXXX XX.XX.XX .XXXXXX. .XXXXXX. .XX..XX."
sprite rock "..XXXX.. .XX.XXX. XX.XXXXX X.XXXXXX XXXXXXXX XXXXXXXX .XXXXXX. ..XXXX.."
sprite gem  "........ ..XXXX.. .XX.XXX. XX.XXXXX .XXXXXX. ..XXXX.. ...XX... ........"
sprite dirt "XXXX.XXX XXXXXXXX X.XXXXXX XXXXXX.X XXXXXXXX XX.XXXXX XXXXXXXX XXXXX.XX"
sprite door "XXXXXXXX X......X X......X X.....XX X.....XX X......X X......X XXXXXXXX"
list map[256]
list fell[256]
var x, y, k, need, level, dx, dy, n, c, move

def dig() {
  level += 1  need = 5 + level  move = 0
  for k = 0 to 255 {
    n = rnd(100)
    map[k] = 1
    if n < 13 + level * 2 { map[k] = 2 }
    if n > 94 { map[k] = 3 }
    if n < 5 { map[k] = 0 }
    if k < 16 or k > 239 or k % 16 == 0 or k % 16 == 15 { map[k] = 5 }
    fell[k] = 0
  }
  for n = 1 to need { k = 17 + flr(rnd(14)) + 16 * flr(rnd(14))  if map[k] != 5 { map[k] = 3 } }
  x = 1 + flr(rnd(14))  y = 1
  map[x + 16] = 0  map[x + 32] = 1  map[x + 15] = 5 * (x == 1)
  map[17 + flr(rnd(14)) + 208] = 4
}

start { level = 0  dig() }

frame {
  if move { move -= 1 }
  dx = right - left  dy = (down - up) * (dx == 0)
  if move == 0 and (dx or dy) {
    move = 6
    k = x + dx + 16 * (y + dy)
    c = map[k]
    if c == 2 and dy == 0 and map[k + dx] == 0 { map[k + dx] = 2  map[k] = 0  c = 0  noise 3 }
    if c == 1 { noise 1 }
    if c == 3 { need -= 1  score += 10  beep 72, 3  beep 79, 6 }
    if c == 4 and need <= 0 { score += 50 * level  beep 60, 6  beep 67, 9  beep 72, 14  dig()  c = 9 }
    if c < 2 or c == 3 { x += dx  y += dy  map[k] = 0 }
  }

  if time % 9 == 0 {
    for k = 239 to 16 step -1 {
      if map[k] == 2 or map[k] == 3 {
        n = 0
        if map[k + 16] == 0 { n = 16 }
        else if map[k + 16] == 2 or map[k + 16] == 3 {
          if map[k + 1] == 0 and map[k + 17] == 0 { n = 1 }
          else if map[k - 1] == 0 and map[k + 15] == 0 { n = -1 }
        }
        c = x + 16 * y
        if n and k + n == c and fell[k] < 2 { n = 0 }
        if n {
          if k + n == c { shake 10  noise 30  over }
          map[k + n] = map[k]  map[k] = 0  fell[k + n] = fell[k] + 1  fell[k] = 0
        } else { if fell[k] { fell[k] = 0  noise 2  shake 1 } }
      }
    }
  }

  cls ink
  for k = 0 to 255 {
    c = map[k]  dx = (k % 16) * 8  dy = flr(k / 16) * 8
    if c == 1 { spr dirt, dx, dy, indigo }
    if c == 2 { spr rock, dx, dy, grey }
    if c == 3 { spr gem, dx, dy, cyan - ((time / 5 + k) % 14 < 1) * 7 }
    if c == 4 { rect dx, dy, 8, 8, slate  spr door, dx, dy, orange + (need <= 0 and time % 16 < 8) }
    if c == 5 { rect dx, dy, 8, 8, slate  rect dx, dy, 7, 7, purple - 1 }
  }
  spr mole, x * 8, y * 8 - (move > 3), peach
  rect 0, 0, 128, 7, ink
  num score, 2, 1, white
  if need > 0 { spr gem, 92, 0, cyan  num need, 102, 1, white } else { text "FIND THE DOOR", 74, 1, yellow }
}
`,
},
];
