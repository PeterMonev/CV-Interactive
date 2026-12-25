# Peter Monev — Interactive 3D CV 🚀

**Live:** https://peter-monev-cv-interactive.vercel.app/

[![The first screen: the ship over a planet at night](public/og-image.jpg)](https://peter-monev-cv-interactive.vercel.app/)

[![A flight through the site, from the first screen to the black hole](docs/tour.webp)](https://peter-monev-cv-interactive.vercel.app/)

A CV you fly through. There is one ship and one camera, and the scroll wheel is
the throttle. Built with React 18, Three.js and Vite, in English and Bulgarian.

Nothing in the background is a video: all of it is drawn live, in the browser.
And all of the text is ordinary HTML in front of it, so the CV can still be
read, selected and searched like any other page.

---

## The route

| Section | Where that is |
|---|---|
| Home | Over a planet at night. The ship can be turned by hand and painted in five colours. |
| About | The ship comes apart into what an application is made of: interface, API, business logic, database. |
| Experience | One gate for every job, with the company and the dates written over it. |
| Education | Down the axis of a turning space station. |
| Certificates | Along the rings of a gas giant, where every certificate is a satellite. A click opens the original. |
| Skills | Five planets, with the technologies going round them. |
| Projects | The usual cards, and after them the same screenshots in lit frames that break into tiles as you fly through. |
| Contact | A black hole. A message that has been sent leaves with the ship. |

---

## How it is built

**One canvas and one number.** The first version of this site had a WebGL scene
in every section, seven in all. A browser grants roughly 16 WebGL contexts and
silently takes the oldest one back when there are more, so a page like that is
one open tab away from going blank. Now there is a single canvas behind the
whole page and a single number that says how far along the route it is. Every
section is worth one unit of it. The scenes look only at that number and never
at pixels, so a font that loads late or a change of language cannot leave
anything in the wrong place. (`src/stage/timeline.js`)

**It opens before it is finished.** The first screen takes a sky, one planet and
about a megabyte, all of it asked for in the head of the page. The ship flies in
as soon as it is there, and the rest of the route is put together behind it, a
few milliseconds per frame, the nearest place first. A shader that is compiled
in the middle of a scroll is a freeze, and so is a texture that is uploaded
there, so every place is drawn once where nobody can see it, one piece per
frame, and unless it is needed at once only while the page stands still. A click
in the menu that is faster than all of this waits in a tunnel of light.
(`src/stage/pace.js`)

**Frame times decide the resolution.** There is no list of phone models. When
too many frames are late the scene is drawn with a few pixels fewer, and it
gets them back while everything is at rest.

**The models are programs.** The ship, the gates, the station, the satellites,
the rocks and the picture frames are Python scripts for Blender, in
`tools/blender`. The ship is 117,000 triangles in 860 KB, everything else
95,000 in 885 KB. Only one half of the ship is downloaded, and one slice of
everything that is round.

**Lacquer is a mirror.** The reflections on the hull are not looked up in a
blurred picture of the surroundings. Every pixel works out what it sees: the
nebula, the planet below, the gate that is going past, and a row of lamps that
hangs nowhere else. (`src/stage/paint.js`)

**The black hole bends light.** For every pixel, the ray of light that ends
there is looked up in a table of paths through curved space, which the browser
works out once at the start. The ring over the top of it is the far side of the
disc, seen because its light was bent round to us. (`src/stage/bend.js`)

**No photographs of space.** Stone and metal grain are drawn by the graphics
card when the page opens. The nebula and the planets take it anywhere from
twenty seconds to ten minutes each, so those are drawn ahead by `tools/bake`:
5.5 MB for a computer, 1.7 MB for a phone.

**The scene can fail without taking the page along.** A lost WebGL context is
rebuilt up to three times. After that, or without WebGL, or for a visitor who
has asked for less motion, there is a still picture. The text does not depend
on any of it.

---

## Other things worth reading

**The contact form sends from the browser** — `api/contact.js`.
Web3Forms sit behind bot protection that answers a datacentre request with a
challenge page, so a serverless function can never forward the mail. The
function verifies the Cloudflare Turnstile token and nothing else; the page
does the sending. A missing or wrong secret is treated as this server being
misconfigured rather than as the sender's fault, and the message goes through
anyway — a contact form that silently eats mail is worse than one that lets a
rare spam through.

**Reveal animations cannot hide the page** — `src/utils/seen.js`.
Text that fades in starts out invisible, so if the trigger never fires the
section stays blank forever, with no error to say why. There are two triggers:
an `IntersectionObserver`, and a look at the page a few times a second while it
is moving. Whichever comes first wins.

**The lettering on the hull is geometry** — `src/stage/marks.js`.
Every mark is cut out of the hull's own triangles, so it bends where the hull
bends and breaks where a panel ends. All of it is printed from one 52 KB sheet.

**One type scale** — `src/styles/global.css`.
Twenty font sizes, ten of them crammed between 10.5 and 14.5px, are now nine
tokens on a ratio.

---

## What else is on the page

* **A working terminal** — `about`, `boost`, `certs`, `clear`, `contact`, `cv`,
  `education`, `experience`, `goto`, `grep`, `help`, `open`, `paint`,
  `projects`, `roll`, `skills`, `whoami`, and one that is not listed.
* **A command palette** — `Ctrl/Cmd + K`, with search across every section and
  credential.
* **Two case studies** — how RehearsalHub and the instruments marketplace are
  each put together, written from the repositories rather than from memory.
* **GitHub activity** — read from the contribution calendar by `api/github.js`.
* **Two languages** — English and Bulgarian, switched without a reload. What is
  written on the gates and the satellites changes with the page.
* **Keyboard support** — a skip link, a focus trap in the palette, and no
  focusable element hidden behind an invisible face.
* **A custom cursor** that opens over anything clickable, gets out of the way
  over text fields, and takes the colour of the section it is in.

---

## Stack

| | |
|---|---|
| Framework | React 18.3 |
| Build | Vite 5 |
| 3D | Three.js 0.165, with its own shaders |
| Models | Blender 5.2, scripted in Python |
| Animation | GSAP 3.15 |
| Icons | lucide-react |
| Analytics | @vercel/analytics |
| Styling | plain CSS, in `src/styles` |
| Hosting | Vercel, with two serverless functions in `api/` |

No UI library, no CSS framework, no state manager.

---

## Layout

```text
api/            serverless: Turnstile verification, GitHub activity
docs/           the moving picture in this file
src/
  assets/
    models/     the packed models
    sky/        the nebula and the planets
  components/
    chrome/     nav, cursor, command palette, opening screen, footer
    sections/   one file per section
    ui/         Reveal, the pinned passages, the paint bar, shared pieces
  data/         all copy and content, bilingual, no strings in components
  hooks/        reveal, Turnstile
  i18n/         the two dictionaries
  stage/        everything behind the page: engine, light, ship, planets
    acts/       one file per place on the route
  styles/       global.css for the page, stage.css for what lies behind it
  utils/        small helpers
tools/
  blender/      the scripts the models come from
  bake/         the programs that draw the nebula and the planets
  pack.mjs      thins and compresses the models
```

Content lives in `src/data`. Nothing user-facing is written inside a component.

---

## Run it

```bash
npm install
npm run dev
```

Then open http://localhost:5173.

The 3D, the terminal and both languages work with no configuration. Only the
contact form needs keys — copy `.env.example` to `.env.local` and fill in what
you want to test. Without them the form opens the visitor's own mail client.

```bash
npm run build
npm run preview
```

---

## A note on the numbers

Anything measurable in this README was measured, not estimated. Where a
comment in the source quotes a figure — a pixel count, a threshold, a frame
budget — it came from reading the rendered output back, and the comment says
which. Several of them record something that turned out to be wrong the first
time.
