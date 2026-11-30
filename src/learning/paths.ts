export interface LearningStep {
  id: string
  title: string
  /** What to do, written for a 10-year-old (a grown-up can help). */
  how: string
  /** How you know you've got it. */
  check: string
}
export interface LearningPath {
  id: string
  title: string
  emoji: string
  blurb: string
  needs: string
  steps: LearningStep[]
}

export const LEARNING_PATHS: LearningPath[] = [
  {
    id: 'roblox', title: 'Roblox Studio', emoji: '🧱',
    blurb: 'Build your own Roblox world and make things happen in it.',
    needs: 'A computer with Roblox Studio (free) and a Roblox account.',
    steps: [
      { id: 'install', title: 'Get Roblox Studio running', how: 'Download Roblox Studio from create.roblox.com, sign in, and open the Baseplate template.', check: 'You see a flat green grid in the 3D window.' },
      { id: 'camera', title: 'Move around', how: 'Hold the right mouse button and use W A S D to fly. Scroll to zoom. Press F on a part to focus on it.', check: 'You can look at the baseplate from every side without getting lost.' },
      { id: 'parts', title: 'Add and move Parts', how: 'On the Home tab, click Part. Use Move, Scale and Rotate to make a wall, a floor and a roof.', check: 'You built a simple house from at least 4 parts.' },
      { id: 'props', title: 'Colors and materials', how: 'Select a part. In the Properties window change Color and Material (brick, wood, neon, glass).', check: 'Every part of your house has its own color or material.' },
      { id: 'anchor', title: 'Anchor your build', how: 'Select everything and turn on Anchored in Properties, then press Play (F5).', check: 'Your house stays put when you play, instead of falling apart.' },
      { id: 'script', title: 'Your first script', how: 'Add a Part, then add a Script inside it (click + beside the part in the Explorer). Type: script.Parent.BrickColor = BrickColor.new("Bright red") and press Play.', check: 'The part turns red when the game starts.' },
      { id: 'touch', title: 'Make something happen when touched', how: 'In a Script write: script.Parent.Touched:Connect(function() script.Parent.BrickColor = BrickColor.Random() end). Walk into the part when you Play.', check: 'The part changes color each time you touch it.' },
      { id: 'spawn', title: 'Spawn point and a lava floor', how: 'Add a SpawnLocation. Make a red Part, and use Touched to set the player’s Humanoid health to 0.', check: 'You start at your spawn and the lava resets you.' },
      { id: 'publish', title: 'Save and share', how: 'File → Publish to Roblox. Then ask a grown-up to help you invite a friend to try it.', check: 'Someone else played your world.' },
    ],
  },
  {
    id: 'printing', title: '3D printing', emoji: '🖨️',
    blurb: 'Design something, slice it and print it for real.',
    needs: 'A 3D printer, filament, a computer with Tinkercad (free, in a browser) and a slicer (for example Cura or PrusaSlicer). A grown-up should be nearby when the printer is hot.',
    steps: [
      { id: 'how', title: 'How a printer works', how: 'Watch a printer run for a few minutes. It melts plastic and lays it down one thin layer at a time, from the bottom up.', check: 'You can explain layers, nozzle and bed in your own words.' },
      { id: 'safety', title: 'Safety first', how: 'The nozzle is over 200 °C and the bed is hot too. Never touch them while hot, keep hair and sleeves back, and print with a grown-up around.', check: 'You can name three things that get hot or pinch fingers.' },
      { id: 'tinkercad', title: 'First design in Tinkercad', how: 'Sign in to tinkercad.com, make a new design, drag in a box and a cylinder, and combine them into a keychain shape.', check: 'You have a design with at least 3 shapes.' },
      { id: 'hole', title: 'Holes and groups', how: 'Turn a shape into a Hole and Group it with a solid to cut a hole through it.', check: 'Your keychain has a hole for a ring.' },
      { id: 'size', title: 'Check the size', how: 'Click a shape and read its width, length and height in millimetres. Make your keychain about 40 × 20 × 3 mm.', check: 'It is thick enough (at least 2 mm) and fits on the bed.' },
      { id: 'export', title: 'Export and slice', how: 'Export as STL. Open it in the slicer, pick the printer and PLA, and look at the layer preview.', check: 'You see the sliced layers and an estimated print time.' },
      { id: 'print', title: 'Print it', how: 'With a grown-up, send the file to the printer, watch the first layer go down, and wait for the bed to cool.', check: 'You have a finished print in your hand.' },
      { id: 'remove', title: 'Take it off and clean up', how: 'Let it cool, flex the bed or use the scraper gently, and trim any stringy bits.', check: 'It came off in one piece.' },
      { id: 'improve', title: 'Make version 2', how: 'Change something: thicker, a different shape, your name on it. Print it again.', check: 'You can say what you changed and why.' },
    ],
  },
  {
    id: 'piano', title: 'Piano', emoji: '🎹',
    blurb: 'From finding middle C to playing a whole tune with both hands.',
    needs: 'A piano or keyboard. Practice 10–15 minutes a day beats one long session.',
    steps: [
      { id: 'sit', title: 'Sit and hold your hands', how: 'Sit tall, elbows level with the keys, feet flat. Curve your fingers like you hold a small ball. Fingers are numbered 1 (thumb) to 5.', check: 'Your wrists stay level and fingers stay curved.' },
      { id: 'keys', title: 'Find the keys', how: 'Black keys come in groups of 2 and 3. The white key just left of the 2 black keys is C. Find every C on the piano.', check: 'You can find C, D and E with your eyes closed to the groups.' },
      { id: 'cfive', title: 'Five-finger C position', how: 'Put your right thumb on middle C and one finger on each next white key: C D E F G. Play up and down slowly.', check: 'You can play C–G and back evenly.' },
      { id: 'rhythm', title: 'Count the beat', how: 'Clap and count 1 2 3 4. Play C on every beat, then two on a beat (quarter vs half notes).', check: 'You keep a steady beat for 8 bars.' },
      { id: 'tune1', title: 'First tune: Ode to Joy', how: 'Right hand: E E F G, G F E D, C C D E, E D D. Go slowly and don’t stop.', check: 'You can play the first line without mistakes three times in a row.' },
      { id: 'left', title: 'Left hand', how: 'Put your left pinky (5) on the C below middle C and play C D E F G down to up. Then play the tune’s bass notes C and G.', check: 'Your left hand can play C–G smoothly.' },
      { id: 'both', title: 'Hands together', how: 'Play right hand on top and one low left note under each bar. Go slower than you think.', check: 'You can play 4 bars with both hands.' },
      { id: 'read', title: 'Start reading notes', how: 'Learn the staff: the five lines and four spaces. Treble clef: E G B D F on the lines, F A C E in the spaces.', check: 'You can name 5 notes on the staff, fast.' },
      { id: 'perform', title: 'Play for someone', how: 'Pick your favorite tune from this path and play it for family.', check: 'You played it all the way through to the end.' },
    ],
  },
  {
    id: 'violin', title: 'Violin', emoji: '🎻',
    blurb: 'From a good hold to your first song. A teacher or a grown-up helping makes this much easier.',
    needs: 'A violin that fits you, a bow with rosin, and a tuner (a phone app is fine).',
    steps: [
      { id: 'hold', title: 'Hold the violin', how: 'Rest it on your collarbone and left shoulder, chin on the chin rest, left hand cradling the neck. Keep your neck relaxed.', check: 'You can hold it for 30 seconds without it sliding.' },
      { id: 'bow', title: 'Bow hold', how: 'Make a soft “bunny” hold: thumb bent on the frog, fingers curved over the stick, pinky on top.', check: 'Your thumb is bent and your pinky stays curved.' },
      { id: 'pizz', title: 'Pluck the strings', how: 'Name the strings from the thin one: E A D G. Pluck each one with your right index finger.', check: 'You can say and pluck E A D G in order.' },
      { id: 'open', title: 'Open-string bowing', how: 'Draw the bow straight across the A string halfway between the bridge and the fingerboard. Do long slow bows, down and up.', check: 'You get a steady sound, not a scratch, for 4 slow bows.' },
      { id: 'tune', title: 'Check the tuning', how: 'Use the tuner on each open string with a grown-up. Never turn the pegs far on your own.', check: 'All four strings read as in tune.' },
      { id: 'fingers', title: 'First finger notes', how: 'On the A string, put the left first finger down near the scroll (B), then second (C♯) and third (D). Use tape marks to help.', check: 'You can play A B C♯ D slowly and in tune.' },
      { id: 'song', title: 'First song: Twinkle', how: 'Play Twinkle, Twinkle, Little Star using open E and A strings and the first fingers.', check: 'You can play the first line.' },
      { id: 'rhythm', title: 'Steady rhythm', how: 'Clap and count the beat, then bow it: four slow, then four quick notes on an open string.', check: 'You play a steady beat for 8 bars.' },
      { id: 'perform', title: 'Play for someone', how: 'Play Twinkle all the way through for family.', check: 'You played it from start to finish.' },
    ],
  },
]

export const pathById = (id: string) => LEARNING_PATHS.find((p) => p.id === id)
export const stepKey = (pathId: string, stepId: string) => `${pathId}.${stepId}`
