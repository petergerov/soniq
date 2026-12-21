// Beispiel-Songs (ideas.md, Idee 22): fest eingebaute Vorlagen im Vorlagen-Menü, in vier Gruppen (EXAMPLE_GROUPS).
// Anders als die Würfel zeigen sie eine vollständige Beschreibung und Lyrics mit [Verse]/[Chorus]-Marken.
// Namen übersetzt (ex_<id>, Gruppen preset_group_<gruppe>), Inhalt Englisch wie alle Prompts.
import type { PresetValues } from "../../../../shared/api.ts";

/** Gruppe im Vorlagen-Menü */
export type ExampleGroup = "songs" | "instrumental" | "live" | "artists";

/** Reihenfolge der Gruppen im Menü */
export const EXAMPLE_GROUPS: readonly ExampleGroup[] = ["songs", "instrumental", "live", "artists"];

export interface ExampleSong {
  id: string;
  /** Künstler-Vorlagen beschreiben nur den Klang; der Name steht allein im Menü, nie im Stil-Text ans Modell. */
  group: ExampleGroup;
  title: string;
  prompt: string;
  /** Instrumental: "" (die Lyrics-Auswahl steht dann auf Instrumental) */
  lyrics: string;
  values: Pick<PresetValues, "style" | "vocals" | "vocal_language" | "duration" | "bpm" | "keyscale" | "timesignature">;
}

/** Wert im Vorlagen-Menü; eigene Vorlagen können so nicht heißen (Doppelpunkt) */
export const EXAMPLE_PREFIX = "example:";

export const EXAMPLE_SONGS: readonly ExampleSong[] = [
  {
    id: "funk_rock",
    group: "songs",
    title: "Neon Grease",
    prompt: "a sweaty basement club at midnight, everybody moving, tight and playful",
    lyrics: `[intro]

[verse]
Pull the fader, kill the lights
Basement walls are shaking tonight
Got a bassline crawling up my spine
Every step falls right in line

[pre-chorus]
Hold it, hold it, wait for the drop

[chorus]
Neon grease on the dance floor
Can't sit still, gotta give you more
Turn it up till the windows break
Shake it loose for the rhythm's sake

[verse]
Horns come in like a city bus
Nobody here is making a fuss
Slap that string and let it ring
Feel the floor begin to swing

[chorus]
Neon grease on the dance floor
Can't sit still, gotta give you more
Turn it up till the windows break
Shake it loose for the rhythm's sake

[bridge]
Break it down, just the drums and me
Count it in, one two three

[chorus]
Neon grease on the dance floor
Can't sit still, gotta give you more

[outro]`,
    values: {
      style: "funk rock, slap bass, wah guitar, punchy drums, brass stabs, male vocals, energetic",
      vocals: "song", vocal_language: "en", duration: 150, bpm: 112, keyscale: "E minor", timesignature: "4",
    },
  },
  {
    id: "synthwave",
    group: "songs",
    title: "Afterglow Drive",
    prompt: "driving along an empty coastal highway at night, city lights fading in the mirror",
    lyrics: `[intro]

[verse]
Taillights bleeding into rain
Radio is playing our song again
Ocean on the left, the city behind
Nothing but the road on my mind

[pre-chorus]
And the night is wide open

[chorus]
Afterglow, afterglow
Take me where the long roads go
Hearts on fire, engines low
Chasing the afterglow

[verse]
Polaroids on the dashboard shake
Every mile a memory we make
Static whispers, neon skies
Starlight falling in your eyes

[chorus]
Afterglow, afterglow
Take me where the long roads go
Hearts on fire, engines low
Chasing the afterglow

[instrumental]

[outro]
Chasing the afterglow`,
    values: {
      style: "synthwave, retro 80s, analog synth bass, gated reverb drums, shimmering pads, female vocals, nostalgic",
      vocals: "song", vocal_language: "en", duration: 180, bpm: 100, keyscale: "A minor", timesignature: "4",
    },
  },
  {
    id: "folk_ballad",
    group: "songs",
    title: "Kitchen Light",
    prompt: "an old farmhouse kitchen in late autumn, a letter to someone far away",
    lyrics: `[intro]

[verse]
The kettle hums the way it used to
Your chair still faces the door
I left the kitchen light on for you
Like I did the year before

[chorus]
So come home when the fields are golden
Come home when the river runs slow
I'll keep the kitchen light burning
Till the last of the swallows go

[verse]
The apple trees are heavy with waiting
The dog still sleeps by the gate
I write your name on the fogged-up window
And tell myself it's not too late

[chorus]
So come home when the fields are golden
Come home when the river runs slow
I'll keep the kitchen light burning
Till the last of the swallows go

[bridge]
And if the road is long, I'll wait
If the road is long, I'll wait

[outro]
I'll keep the kitchen light on`,
    values: {
      style: "indie folk, acoustic ballad, fingerpicked guitar, soft piano, warm, intimate, male vocals",
      vocals: "song", vocal_language: "en", duration: 165, bpm: 76, keyscale: "G major", timesignature: "4",
    },
  },
  {
    id: "boom_bap",
    group: "songs",
    title: "Concrete Notebook",
    prompt: "a rapper on a rooftop at dusk, looking back on growing up in the neighborhood",
    lyrics: `[intro]

[verse]
Pen to the page and the page to the street
Every block that I walked put a drum in my feet
Corner store lights and a borrowed beat
Mama said slow down, but I never could sleep
Concrete notebook, every line is a scar
Wrote it on the bus, wrote it under the stars
Now the same old rooftop, the same old view
But I see it all different, yeah, I see it brand new

[chorus]
This is for the ones on the corner still
Grinding every day with a dream to fulfil
Hands up high where the city can see
Concrete notebook, that's the story of me

[verse]
Crates full of vinyl and a cracked MPC
Learned every sample by the age of thirteen
Friends took the long way, some took the fast
I just kept writing to outrun the past
Now the kids on the block know the words to the hook
Funny how a life fits inside of a book

[chorus]
This is for the ones on the corner still
Grinding every day with a dream to fulfil
Hands up high where the city can see
Concrete notebook, that's the story of me

[outro]`,
    values: {
      style: "boom bap hip hop, dusty vinyl samples, punchy kick and snare, jazzy piano loop, male rap vocals",
      vocals: "song", vocal_language: "en", duration: 150, bpm: 90, keyscale: "D minor", timesignature: "4",
    },
  },
  {
    id: "beat_pop",
    group: "artists",
    title: "Marmalade Morning",
    prompt: "a sunny Saturday morning on a busy little street in 60s Liverpool",
    lyrics: `[intro]

[verse]
Marmalade morning, the kettle is singing
Sunshine is pouring all over the street
Somebody's whistling, the church bells are ringing
And everyone's tapping their feet

[chorus]
Oh, won't you come along with me
Down where the morning's free
Hold my hand and you will see
It's a marmalade morning for you and me

[verse]
Postman is waving, the paper boy's running
Mrs. McKinley is hanging her sheets
Everyone's smiling, the weekend is coming
And love's in the air on the streets

[chorus]
Oh, won't you come along with me
Down where the morning's free
Hold my hand and you will see
It's a marmalade morning for you and me

[bridge]
Ooh, and when the rain comes falling down
We'll paint the sky above the town

[chorus]
Oh, won't you come along with me
It's a marmalade morning for you and me

[outro]`,
    values: {
      style: "60s british pop rock, merseybeat, jangly electric and acoustic guitars, melodic bass, tight drums with tambourine, piano, close two and three part vocal harmonies, catchy, warm vintage recording",
      vocals: "song", vocal_language: "en", duration: 150, bpm: 126, keyscale: "G major", timesignature: "4",
    },
  },
  {
    id: "psych_prog",
    group: "artists",
    title: "Glass Horizon",
    prompt: "drifting through a vast empty landscape at dusk, clocks ticking, thoughts about time and the machine of modern life",
    lyrics: `[intro]

[verse]
Morning comes like a slow machine
Grinding light through the window screen
All the faces on the evening train
Wearing masks they will wear again

[chorus]
And we drift toward the glass horizon
Where the sky and the ocean meet
Every clock is a quiet prison
Every heartbeat a borrowed beat

[guitar solo]

[verse]
Children laughing in a field of wire
Old men dreaming of a distant fire
Money talking in a hollow voice
Tell me, friend, did we ever have a choice

[chorus]
And we drift toward the glass horizon
Where the sky and the ocean meet
Every clock is a quiet prison
Every heartbeat a borrowed beat

[instrumental]

[outro]`,
    values: {
      style: "psychedelic progressive rock, 70s, spacious bluesy lead guitar with long sustain and delay, hammond organ, analog synth pads, deep slow bass, laid-back drums, ethereal female backing vocals, calm melancholic male vocals, atmospheric, long instrumental passages",
      vocals: "song", vocal_language: "en", duration: 300, bpm: 64, keyscale: "D minor", timesignature: "4",
    },
  },
  {
    id: "heavy_blues_rock",
    group: "artists",
    title: "River of Iron",
    prompt: "a thunderstorm over a mountain highway, a band of giants playing in a stone hall",
    lyrics: `[intro]

[verse]
Woke up this morning with the thunder in my bones
Rode a river of iron down a road of stones
Mama, don't you wait up, don't you leave the light on
By the time the sun comes up, baby, I'll be gone

[chorus]
Ooh, ride on, ride on
River of iron, carry me home
Ooh, ride on, ride on
Gonna shake this mountain till the night is gone

[guitar solo]

[verse]
Got a woman in the valley and a storm on my back
Got a hundred miles of thunder on a midnight track
Every mile I'm running, I can hear her call
Every stone is singing, gonna make the mountain fall

[chorus]
Ooh, ride on, ride on
River of iron, carry me home
Ooh, ride on, ride on
Gonna shake this mountain till the night is gone

[bridge]
Oh, oh, can you feel the ground shake
Oh, oh, every wall is gonna break

[chorus]
Ooh, ride on, ride on
River of iron, carry me home

[outro]`,
    values: {
      style: "70s heavy blues rock, thunderous drums with big room sound, heavy riff based overdriven electric guitar, driving bass, wailing high-pitched male rock vocals, raw, bombastic, swagger, live energy",
      vocals: "song", vocal_language: "en", duration: 210, bpm: 112, keyscale: "E minor", timesignature: "4",
    },
  },
  {
    id: "arena_rock",
    group: "artists",
    title: "Velvet Thunder",
    prompt: "a sold-out stadium at night, a hundred thousand voices singing along under the lights",
    lyrics: `[intro]

[verse]
Ladies and gentlemen, the curtain's rising high
A boy from nowhere with a fire in his eye
He'll sing for kings and he'll sing for the poor
And when the night is over they'll be begging for more

[pre-chorus]
So light the candles, raise the crown

[chorus]
We are the velvet thunder
We are the storm in your heart
Shake the world and tear it under
Every ending is a start

[verse]
Mother, don't you worry, I was born to be free
There's a spotlight waiting and it's calling for me
I'll paint the sky with a thousand stars
And I'll play this piano till it breaks apart

[pre-chorus]
So light the candles, raise the crown

[chorus]
We are the velvet thunder
We are the storm in your heart
Shake the world and tear it under
Every ending is a start

[bridge]
Gloria, gloria, the chorus sings
Higher, higher, on golden wings

[guitar solo]

[chorus]
We are the velvet thunder
Every ending is a start

[outro]`,
    values: {
      style: "theatrical 70s arena rock, layered multi-tracked operatic choir harmonies, piano driven, layered harmonized lead guitar with bright tone, stomping drums, powerful soaring male tenor vocals, dramatic, operatic middle section, anthemic",
      vocals: "song", vocal_language: "en", duration: 240, bpm: 100, keyscale: "C minor", timesignature: "4",
    },
  },
  {
    id: "tulsa_shuffle",
    group: "artists",
    title: "Slow River Road",
    prompt: "a lazy Sunday on a porch in Oklahoma, nowhere to be, letting the day roll by",
    lyrics: `[intro]

[verse]
Got no hurry, got no plan
Sun is sinking on the cotton land
Old dog sleeping by the screen door
Don't need nothing, don't want more

[chorus]
Slow river road, slow river road
Ain't nobody gonna make me go
Let the world spin a little too fast
Slow river road gonna make it last

[verse]
Radio humming something low
Coffee's cold but I don't know
Neighbor waving from his truck
Tip my hat and trust my luck

[chorus]
Slow river road, slow river road
Ain't nobody gonna make me go
Let the world spin a little too fast
Slow river road gonna make it last

[guitar solo]

[verse]
Shadows stretching down the lane
Smells a little like the rain
If you're looking, I'll be here
Same old chair, same old year

[chorus]
Slow river road, slow river road
Ain't nobody gonna make me go

[outro]`,
    values: {
      style: "tulsa sound, laid-back blues rock, swampy shuffle groove, simple drum machine with brushed snare, muted fingerpicked electric guitar, warm round bass, sparse organ, dry intimate mix, relaxed half-whispered low male vocals, understated",
      vocals: "song", vocal_language: "en", duration: 165, bpm: 100, keyscale: "A minor", timesignature: "4",
    },
  },
  {
    id: "slow_blues",
    group: "artists",
    title: "Long Way Down the Line",
    prompt: "a smoky club after midnight, the band locked in, one guitar crying over everything",
    lyrics: `[intro]

[verse]
I been walking since the morning
Got the dust of this whole town on my shoes
Yes, I been walking since the morning
Carrying nothing but these worn-out blues

[chorus]
It's a long way down the line, baby
Such a long way down the line
Every mile I keep on moving
Takes me further from your mind

[guitar solo]

[verse]
Left a letter on the table
Said I'd come back when the river runs dry
Left a letter on the table
Never told you the reason why

[chorus]
It's a long way down the line, baby
Such a long way down the line
Every mile I keep on moving
Takes me further from your mind

[guitar solo]

[outro]`,
    values: {
      style: "slow electric blues rock, expressive stratocaster lead guitar with long string bends and vibrato, hammond organ, steady laid-back drums, warm bass, soulful slightly raspy male vocals, 70s classic rock feel, emotional guitar solos",
      vocals: "song", vocal_language: "en", duration: 210, bpm: 66, keyscale: "E minor", timesignature: "6",
    },
  },
  {
    id: "neo_soul",
    group: "songs",
    title: "Velvet Hours",
    prompt: "a slow Sunday morning in a sunlit apartment, coffee, vinyl and no plans",
    lyrics: `[intro]

[verse]
Morning light on the windowsill
Records spinning and the world stands still
You hum along to a melody
Nothing out there that we need to be

[chorus]
Velvet hours, take your time
Let the sunlight slowly climb
Hold me close, the day can wait
Velvet hours, it's never late

[verse]
Steam is rising from the cup in your hand
Half a dream that we never planned
Every minute moving soft and slow
Baby, there is nowhere else to go

[chorus]
Velvet hours, take your time
Let the sunlight slowly climb
Hold me close, the day can wait
Velvet hours, it's never late

[bridge]
Ooh, the clock forgot our names
Ooh, and nothing is the same

[outro]`,
    values: {
      style: "neo soul, warm rhodes, laid-back swung drums, deep round bass, lush jazzy chords, layered harmonies, smooth female vocals, intimate, warm",
      vocals: "song", vocal_language: "en", duration: 180, bpm: 84, keyscale: "F major", timesignature: "4",
    },
  },
  {
    id: "bossa_nova",
    group: "songs",
    title: "Salt and Sunlight",
    prompt: "a quiet beach town in the late afternoon, sea breeze through an open window",
    lyrics: `[intro]

[verse]
Salt upon your shoulders
Sunlight in your hair
Afternoon is older
Than the summer air

[chorus]
Stay a little longer
Let the tide come in
Every wave is softer
When it starts again

[verse]
Footprints on the water
Fading into blue
Nothing that I'm after
Only being near you

[chorus]
Stay a little longer
Let the tide come in
Every wave is softer
When it starts again

[instrumental]

[outro]`,
    values: {
      style: "bossa nova, nylon string guitar, soft brushed drums, upright bass, gentle flute, breathy soft male vocals, warm, relaxed, sunny",
      vocals: "song", vocal_language: "en", duration: 165, bpm: 128, keyscale: "D major", timesignature: "4",
    },
  },
  {
    id: "lofi",
    group: "instrumental",
    title: "Window Seat",
    prompt: "a rainy afternoon in a small café, studying by the window",
    lyrics: "",
    values: {
      style: "lo-fi hip hop, mellow rhodes, vinyl crackle, soft boom bap drums, warm bass, calm, instrumental",
      vocals: "instrumental", vocal_language: "en", duration: 120, bpm: 80, keyscale: "F major", timesignature: "4",
    },
  },
  {
    id: "cinematic",
    group: "instrumental",
    title: "Over the Ridge",
    prompt: "a lone rider reaches the top of a mountain ridge as the sun breaks through the clouds",
    lyrics: "",
    values: {
      style: "cinematic orchestral, epic strings, french horns, taiko drums, choir, building, triumphant, instrumental",
      vocals: "instrumental", vocal_language: "en", duration: 150, bpm: 0, keyscale: "D minor", timesignature: "4",
    },
  },
  {
    id: "chiptune",
    group: "instrumental",
    title: "Level Seven",
    prompt: "the final level of a retro platform game, racing against the clock",
    lyrics: "",
    values: {
      style: "chiptune, 8-bit, square wave lead, arpeggios, noise drums, fast, playful, instrumental",
      vocals: "instrumental", vocal_language: "en", duration: 90, bpm: 150, keyscale: "C major", timesignature: "4",
    },
  },
  {
    id: "deep_house",
    group: "instrumental",
    title: "Low Tide",
    prompt: "a beach bar at sunset, the crowd slowly starting to dance",
    lyrics: "",
    values: {
      style: "deep house, four on the floor, warm sub bass, soft chord stabs, airy pads, groovy, instrumental",
      vocals: "instrumental", vocal_language: "en", duration: 180, bpm: 122, keyscale: "A minor", timesignature: "4",
    },
  },
  {
    id: "surf_rock",
    group: "instrumental",
    title: "Riptide Run",
    prompt: "a chase along the coast road in a convertible, waves crashing beside the car",
    lyrics: "",
    values: {
      style: "surf rock, twangy reverb drenched electric guitar, fast tremolo picking, driving drums, punchy bass, 60s, energetic, instrumental",
      vocals: "instrumental", vocal_language: "en", duration: 120, bpm: 160, keyscale: "E minor", timesignature: "4",
    },
  },
  {
    id: "western",
    group: "instrumental",
    title: "Dust and Silver",
    prompt: "two strangers face each other on the empty main street of a desert town at high noon",
    lyrics: "",
    values: {
      style: "spaghetti western soundtrack, twangy baritone guitar, lonely whistled melody, mariachi trumpet, galloping percussion, male choir chants, dramatic, cinematic, instrumental",
      vocals: "instrumental", vocal_language: "en", duration: 150, bpm: 90, keyscale: "A minor", timesignature: "4",
    },
  },
  {
    id: "liquid_dnb",
    group: "instrumental",
    title: "Glass City",
    prompt: "flying over a glittering city at night after the rain, lights reflecting everywhere",
    lyrics: "",
    values: {
      style: "liquid drum and bass, fast crisp breakbeats, deep rolling sub bass, lush pads, soulful piano chords, atmospheric, uplifting, instrumental",
      vocals: "instrumental", vocal_language: "en", duration: 180, bpm: 174, keyscale: "C minor", timesignature: "4",
    },
  },
  {
    id: "jazz_trio",
    group: "live",
    title: "Blue Hour Walk",
    prompt: "a half-empty jazz club late at night, the trio playing just for themselves",
    lyrics: "",
    values: {
      style: "jazz piano trio, acoustic grand piano, walking upright bass, brushed drums, swing, late night, relaxed, live recording, instrumental",
      vocals: "instrumental", vocal_language: "en", duration: 150, bpm: 120, keyscale: "F major", timesignature: "4",
    },
  },
  {
    id: "bluegrass",
    group: "live",
    title: "Hollow Creek",
    prompt: "a front porch in the Appalachian hills, friends gathered with their instruments",
    lyrics: `[intro]

[verse]
Down where the Hollow Creek runs cold and clear
My daddy built a cabin and he settled here
Forty acres of the stoniest ground
And a fiddle on the wall for when the sun goes down

[chorus]
Oh, Hollow Creek, keep a-rolling on
Carry me back to where I come from
When the city lights have worn me thin
Hollow Creek, won't you take me in

[instrumental]

[verse]
Mama sang the hymns on a Sunday morn
Brother worked the mill till his hands were torn
Now the road is long and the money's slow
But the water still remembers what I used to know

[chorus]
Oh, Hollow Creek, keep a-rolling on
Carry me back to where I come from
When the city lights have worn me thin
Hollow Creek, won't you take me in

[instrumental]

[chorus]
Oh, Hollow Creek, keep a-rolling on
Carry me back to where I come from

[outro]`,
    values: {
      style: "bluegrass, fast banjo rolls, fiddle, mandolin chops, upright bass, flatpicked acoustic guitar, high lonesome male lead vocals with three-part harmony, live, acoustic",
      vocals: "song", vocal_language: "en", duration: 165, bpm: 130, keyscale: "G major", timesignature: "4",
    },
  },
  {
    id: "flamenco",
    group: "live",
    title: "Andalusian Fire",
    prompt: "a summer night in a courtyard in Seville, dancers clapping in a circle",
    lyrics: "",
    values: {
      style: "rumba flamenca, nylon string guitar with rasgueado strums and fast picados, palmas hand claps, cajon, passionate, spanish, live, instrumental",
      vocals: "instrumental", vocal_language: "en", duration: 150, bpm: 120, keyscale: "A minor", timesignature: "4",
    },
  },
  {
    id: "string_quartet",
    group: "live",
    title: "Letters Unsent",
    prompt: "reading old letters by candlelight in a quiet room, memories coming back",
    lyrics: "",
    values: {
      style: "classical string quartet, two violins, viola, cello, expressive, romantic, chamber music, warm hall acoustics, instrumental",
      vocals: "instrumental", vocal_language: "en", duration: 180, bpm: 72, keyscale: "C minor", timesignature: "4",
    },
  },
  {
    id: "brass_band",
    group: "live",
    title: "Second Line Sunday",
    prompt: "a street parade winding through New Orleans, people dancing with umbrellas",
    lyrics: "",
    values: {
      style: "new orleans brass band, second line, sousaphone bass, trumpets, trombones, saxophone, snare and bass drum parade groove, joyful, live street feel, instrumental",
      vocals: "instrumental", vocal_language: "en", duration: 150, bpm: 104, keyscale: "C major", timesignature: "4",
    },
  },
  {
    id: "celtic",
    group: "live",
    title: "Harbour Reel",
    prompt: "a packed harbour pub on the Irish coast, a session in full swing",
    lyrics: "",
    values: {
      style: "irish folk, fast reel, fiddle, tin whistle, bodhran, bouzouki, acoustic guitar, lively pub session, live, instrumental",
      vocals: "instrumental", vocal_language: "en", duration: 135, bpm: 116, keyscale: "D major", timesignature: "4",
    },
  },
  {
    id: "texas_blues",
    group: "artists",
    title: "Lone Star Shuffle",
    prompt: "a packed roadhouse in Austin, Texas, the band burning through a shuffle at midnight",
    lyrics: `[intro]

[verse]
Well, I got my old guitar and a tank full of gas
Texas in the mirror and the night's going fast
Gonna play till the sun comes creeping through the door
Then we'll turn around and play a little more

[chorus]
Doing the lone star shuffle
Doing the lone star shuffle, baby
Shake it on down, shake it on down
Doing the lone star shuffle all over town

[guitar solo]

[verse]
Got a woman in Dallas and a friend in San Antone
Both of them are asking why I never come home
Tell them I'm a rolling man with a fever in my hand
Long as there's a stage, I'll be playing with the band

[chorus]
Doing the lone star shuffle
Doing the lone star shuffle, baby
Shake it on down, shake it on down
Doing the lone star shuffle all over town

[guitar solo]

[outro]`,
    values: {
      style: "texas blues rock, fiery stratocaster with heavy strings and aggressive attack, shuffle groove, swinging drums, walking bass, hammond organ, gritty soulful male vocals, virtuoso blues guitar solos, live roadhouse energy",
      vocals: "song", vocal_language: "en", duration: 195, bpm: 120, keyscale: "E major", timesignature: "4",
    },
  },
  {
    id: "retro_soul",
    group: "artists",
    title: "Smoke Rings",
    prompt: "a dim bar in a 60s London night, a broken heart and a jukebox",
    lyrics: `[intro]

[verse]
You blow your smoke rings at the ceiling
Like they'll spell out how you're feeling
I've been sitting here since nine
Watching you pretend you're mine

[pre-chorus]
And the jukebox plays our tune
Like it knows I'm leaving soon

[chorus]
Oh, I'm done with your smoke rings, baby
Done with your half-told lies
You can keep all your maybes
I'm keeping my pride

[verse]
Mama warned me 'bout your kind
Sweet talk and a wandering mind
Now the barman calls me dear
Says, honey, what you doing here

[pre-chorus]
And the jukebox plays our tune
Like it knows I'm leaving soon

[chorus]
Oh, I'm done with your smoke rings, baby
Done with your half-told lies
You can keep all your maybes
I'm keeping my pride

[bridge]
I gave you all my sweetest hours
You gave me wilted flowers

[chorus]
Oh, I'm done with your smoke rings, baby
I'm keeping my pride

[outro]`,
    values: {
      style: "retro 60s soul, motown girl group sound, wall of sound production, punchy horn section with baritone sax, tambourine, upright piano, swinging drums, smoky raspy female contralto vocals with jazzy phrasing, doo-wop backing vocals",
      vocals: "song", vocal_language: "en", duration: 180, bpm: 104, keyscale: "D minor", timesignature: "4",
    },
  },
  {
    id: "grunge_acoustic",
    group: "artists",
    title: "Rainwater Room",
    prompt: "an unplugged session in a dim TV studio, candles and lilies on the stage",
    lyrics: `[intro]

[verse]
Rainwater in the attic room
Dripping on a broken tune
I don't mind, I don't mind
Leave the window open wide

[chorus]
And I'm tired, so tired
Of the noise inside my head
Sing me something quiet
Something I forget

[verse]
Paper moths around the light
Burning softly every night
I don't mind, I don't mind
Everything is fine

[chorus]
And I'm tired, so tired
Of the noise inside my head
Sing me something quiet
Something I forget

[instrumental]

[chorus]
And I'm tired, so tired
Something I forget

[outro]`,
    values: {
      style: "unplugged grunge, acoustic guitars, cello, soft brushed drums, muted bass, raw weary raspy male vocals, melancholic, intimate live session, 90s",
      vocals: "song", vocal_language: "en", duration: 180, bpm: 82, keyscale: "E minor", timesignature: "4",
    },
  },
  {
    id: "grunge_electric",
    group: "artists",
    title: "Static Bloom",
    prompt: "a sweaty basement show in Seattle in the early 90s, feedback and flannel",
    lyrics: `[intro]

[verse]
Cut the wires, kill the sun
Everybody's having fun
Swallow every word you say
Smile and let it fade away

[pre-chorus]
Yeah, yeah, yeah

[chorus]
Static bloom, static bloom
Screaming in an empty room
Turn it up and break it down
Nobody hears a sound

[verse]
Paint the walls in neon gray
Let the TV talk all day
Nothing new and nothing wrong
Hum along, hum along

[pre-chorus]
Yeah, yeah, yeah

[chorus]
Static bloom, static bloom
Screaming in an empty room
Turn it up and break it down
Nobody hears a sound

[guitar solo]

[chorus]
Static bloom, static bloom
Screaming in an empty room

[outro]`,
    values: {
      style: "90s grunge, loud quiet loud dynamics, clean chorus guitar in the verses, heavily distorted guitars in the chorus, pounding drums, driving bass, raw raspy screaming male vocals, angsty, garage",
      vocals: "song", vocal_language: "en", duration: 180, bpm: 116, keyscale: "C minor", timesignature: "4",
    },
  },
  {
    id: "folk_gospel",
    group: "artists",
    title: "Rivermouth Hymn",
    prompt: "a stone chapel by the sea, candles, and a choir singing as the storm rolls in",
    lyrics: `[intro]

[verse]
Lay me down where the river meets the sea
Where the salt and the silt make a bed for me
I have walked through the fire of a thousand nights
And I found my religion in the low lamplight

[chorus]
Sing it low, sing it like a hymn
Let the water rise and take me in
There's no altar in this world as true
As the holy ground I share with you

[verse]
Your hands are the soil and your voice is the rain
You are older than sorrow and younger than pain
Let the preachers keep their gold and their stone
I will kneel in the mud and call it home

[chorus]
Sing it low, sing it like a hymn
Let the water rise and take me in
There's no altar in this world as true
As the holy ground I share with you

[bridge]
Oh, oh, let the river run
Oh, oh, till the night is done

[chorus]
Sing it low, sing it like a hymn
Let the water rise and take me in

[outro]`,
    values: {
      style: "soulful folk rock, gospel organ, stomping drums and hand claps, fingerpicked acoustic guitar, deep warm male baritone vocals, gospel choir backing vocals, earthy, spiritual",
      vocals: "song", vocal_language: "en", duration: 210, bpm: 76, keyscale: "D minor", timesignature: "4",
    },
  },
  {
    id: "big_band_soul",
    group: "artists",
    title: "Champagne and Alibis",
    prompt: "a glamorous supper club in the 1950s, a full band on stage and a singer who has had enough",
    lyrics: `[intro]

[verse]
You walk in at a quarter to three
Lipstick on your collar, honey, not from me
Got a story so polished it gleams
But I've seen better acting on the silver screen

[pre-chorus]
Oh, darling, don't you dare
Pour me another one and pretend you care

[chorus]
Champagne and alibis
Diamonds full of little lies
Swing it, baby, one more time
I already know you're lying
Champagne and alibis
Play the band and dry your eyes
I'll be dancing on my own tonight

[verse]
Tell me 'bout the meeting that ran so late
Tell me 'bout the traffic and the broken gate
I'll just smile and I'll sip my wine
'Cause the curtain's coming down on you this time

[pre-chorus]
Oh, darling, don't you dare
Pour me another one and pretend you care

[chorus]
Champagne and alibis
Diamonds full of little lies
Swing it, baby, one more time
I already know you're lying

[instrumental]

[bridge]
I'm not crying, darling, that's the rain
I'm not broken, I'm just done with the game

[chorus]
Champagne and alibis
Play the band and dry your eyes
I'll be dancing on my own tonight

[outro]`,
    values: {
      style: "big band soul pop, swinging brass section, upright bass, jazzy drums with big fills, piano stabs, cinematic retro 50s jazz feel, powerful soulful female vocals with sassy jazzy phrasing, dramatic",
      vocals: "song", vocal_language: "en", duration: 195, bpm: 118, keyscale: "D minor", timesignature: "4",
    },
  },
  {
    id: "piano_soul",
    group: "artists",
    title: "Paper Crown",
    prompt: "a singer alone at a grand piano on an empty stage, one spotlight",
    lyrics: `[intro]

[verse]
You built me a kingdom out of promises
Gave me a crown made of paper and glue
I wore it so proudly in front of the mirror
Never once asking if any was true

[pre-chorus]
And I held on, I held on

[chorus]
So take back your paper crown
I don't need a throne to stand my ground
Let it fall, let it burn, let it all come down
I was never yours to keep, I'm taking back my crown

[verse]
The rooms were all golden whenever you entered
And cold as December the moment you left
I learned how to smile through a storm in the morning
I learned how to hold every word in my chest

[pre-chorus]
And I held on, I held on

[chorus]
So take back your paper crown
I don't need a throne to stand my ground
Let it fall, let it burn, let it all come down
I was never yours to keep, I'm taking back my crown

[bridge]
And if you call, I won't run
I'm not the girl you thought you'd won

[chorus]
So take back your paper crown
I was never yours to keep, I'm taking back my crown

[outro]`,
    values: {
      style: "soul piano ballad, sparse grand piano, swelling strings, jazz tinged chords, powerful smoky female contralto vocals with soulful runs, emotional, slow build from intimate to a big finale",
      vocals: "song", vocal_language: "en", duration: 210, bpm: 70, keyscale: "C minor", timesignature: "4",
    },
  },
  {
    id: "whisper_pop",
    group: "artists",
    title: "Lights Off",
    prompt: "a dark bedroom at 3 am, the city humming outside the window",
    lyrics: `[intro]

[verse]
Turn the lights off, I can see you better
Shadows on the wall in a navy sweater
You say nothing and it says enough
I don't scare easy but you're scaring me, love

[pre-chorus]
Shh, don't move

[chorus]
Lights off, lights off
Tell me everything you never told
Lights off, lights off
I like you better when the room is cold

[verse]
Counting heartbeats like they owe me money
Everything you say sounds a little funny
I could leave, but I'd rather stay
Watch the dark eat the rest of the day

[pre-chorus]
Shh, don't move

[chorus]
Lights off, lights off
Tell me everything you never told
Lights off, lights off
I like you better when the room is cold

[bridge]
I'm not afraid of the dark
I'm afraid of where you are

[chorus]
Lights off, lights off
I like you better when the room is cold

[outro]`,
    values: {
      style: "dark minimal pop, whispered close-mic breathy female vocals, layered whisper harmonies, deep distorted sub bass, sparse finger snaps and clicks, eerie synth pad, intimate, moody",
      vocals: "song", vocal_language: "en", duration: 165, bpm: 96, keyscale: "A minor", timesignature: "4",
    },
  },
  {
    id: "glam_synthpop",
    group: "artists",
    title: "Rhinestone Riot",
    prompt: "a small-town girl takes the stage at a glittering drag-bar disco, the crowd going wild",
    lyrics: `[intro]

[verse]
Left my hometown in a borrowed car
Glitter on my eyelids, dreaming of a star
Mama said, baby, you'll be back in a week
Now they scream my name every night of the week

[pre-chorus]
Turn it up, turn it up, turn it up loud

[chorus]
It's a rhinestone riot
Can't keep me quiet
Spin me round in the disco light
Every heart in the room is mine tonight
Rhinestone riot
Go on and try it
Throw your hands up, let the glitter fly
We were born to be too much tonight

[verse]
Small-town boys in their pickup trucks
Never knew what to do with a girl like us
Now the whole wide world is singing along
To the girl they said would never belong

[pre-chorus]
Turn it up, turn it up, turn it up loud

[chorus]
It's a rhinestone riot
Can't keep me quiet
Spin me round in the disco light
Every heart in the room is mine tonight

[bridge]
Hey! Hey! Shake it like you mean it
Hey! Hey! Scream it till you feel it

[chorus]
Rhinestone riot
Go on and try it
Throw your hands up, let the glitter fly
We were born to be too much tonight

[outro]`,
    values: {
      style: "theatrical 80s synth pop, glam, big gated drums, bright analog synths, disco bass, huge sing-along chorus, campy, euphoric, powerful dramatic female vocals",
      vocals: "song", vocal_language: "en", duration: 195, bpm: 120, keyscale: "E major", timesignature: "4",
    },
  },
];
