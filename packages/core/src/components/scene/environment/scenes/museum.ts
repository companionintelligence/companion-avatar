import type { Stage, Thing } from '@ci-avatar/engine/walk'
import { JUNE } from '../../avatar/AvatarOptions'
import type { SceneSpec } from './sceneSpec'

/** Back left, back right, near left, near right. Each machine faces its bay's local +Z. */
export const bays = [
  { x: -1.43, z: -3.36, yaw: 0 },
  { x: 1.43, z: -3.36, yaw: 0 },
  { x: -2.8, z: -0.85, yaw: 0.74 },
  { x: 2.8, z: -0.85, yaw: -0.74 }
] as const

type Bay = (typeof bays)[number]
type Exhibit = Pick<Thing, 'id' | 'label' | 'words' | 'line' | 'use'> & { tall?: boolean }

function point({ x, z, yaw }: Bay, side: number, front: number) {
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  return { x: x + c * side + s * front, z: z - s * side + c * front }
}

function exhibit(bay: Bay, { tall, use, ...thing }: Exhibit): Thing {
  // Leave the display in view. The guide steps up to the edge of the case on the aisle side.
  const aisle = bay.x < 0 ? 1 : -1
  const round = thing.id === 'cray'
  const face = point(bay, 0, round ? 0.6 : 0.18)
  const y = tall ? 1.2 : 1.12
  // The keyboard and mouse coordinates are local to their cases. They sit lower and farther
  // back than a front-panel switch, so bring the guide closer while keeping the desk clear.
  const [side, height, front] = use?.hand ?? [aisle * 0.18, y, 0.49]
  const key = point(bay, side, front)
  const beside = use?.hand ? point(bay, aisle * 0.4, 0.89) : point(bay, aisle * 0.47, 1.01)
  return {
    ...thing,
    at: [face.x, y, face.z],
    stand: round ? point(bay, 0.86, 1.36) : beside,
    size: tall ? [1.28, 1.36, 0.78] : [0.93, 0.79, 0.76],
    ...(use && { use: { ...use, hand: [key.x, height, key.z] as const } })
  }
}

function gallery(
  details: Pick<SceneSpec, 'id' | 'label' | 'title' | 'about' | 'guide'>,
  machines: readonly [Exhibit, Exhibit, Exhibit, Exhibit]
): SceneSpec {
  const floor: Stage['floor'] = {
    bounds: [
      [
        { x: -4.45, z: -4.76 },
        { x: 4.45, z: -4.76 },
        { x: 4.45, z: 3.8 },
        { x: -4.45, z: 3.8 }
      ]
    ],
    objects: bays
      .filter((_, i) => machines[i].id !== 'cray')
      .map((bay) => [
        point(bay, -0.96, -0.57),
        point(bay, 0.96, -0.57),
        point(bay, 0.96, 0.57),
        point(bay, -0.96, 0.57)
      ]),
    circles: machines[0].id === 'cray' ? [{ x: bays[0].x, z: bays[0].z, radius: 1.12 }] : []
  }
  return {
    ...details,
    host: JUNE,
    room: true,
    softShadow: true,
    look: {
      cameraDistance: 3.42,
      portraitCameraDistance: 3.3,
      cameraTargetDrop: 0.55,
      portraitCameraTargetDrop: 0.44,
      shift: 0.15,
      figureScale: 0.94,
      closest: 0.45,
      indoors: true,
      iblIntensity: 0.42,
      rigScale: 0.65
    },
    stage: {
      floor,
      start: { x: 0, z: 0, yaw: 0 },
      things: bays.map((bay, i) => exhibit(bay, machines[i])),
      seats: []
    }
  }
}

const stories = ['story', 'tell me a story', 'what was it like', 'take me back']
const questions = ['quiz', 'quiz me', 'ask me a question', 'challenge', 'riddle']
const reveal = ['answer', 'tell me the answer', 'give up', 'no idea', 'tell me why']

/** Historical sources and a question to try in each gallery are in docs/MUSEUM.md. */
export const museumScenes: readonly SceneSpec[] = [
  gallery(
    {
      id: 'museum-1960s',
      label: '1960s · The payroll room',
      title: 'Payroll room',
      about: 'Follow a time card from the reader to a printed pay slip.',
      guide: {
        hello: 'It’s payday in the sixties. I’m {name}. Can you find where the hours go in and where the pay slips come out?',
        setting:
          'The visitor can see an IBM 1401 processor, a 2401 tape drive from the later System/360 family, a 1402 card reader and a 1403 printer in a comparative display.',
        topics: [
          {
            id: 'story',
            words: stories,
            line: 'Imagine it’s Friday. You spot a missing shift on a pay slip. Would you check the hours on the original card first?'
          },
          {
            id: 'quiz',
            words: questions,
            line: 'A stack of eight hundred cards is waiting. At top speed, how many minutes would the reader need?'
          },
          {
            id: 'answer',
            words: [...reveal, 'one minute', 'a minute', 'sixty seconds'],
            line: 'One minute. The reader could take in eight hundred cards in that time.'
          }
        ],
        otherwise: 'This tour is scripted. Ask about the card reader, wind the reels, or say quiz me.',
        asks: [
          { label: 'Card reader', ask: 'Show me the card reader', icon: 'book' },
          { label: 'Tape drive', ask: 'What did the tape drive store?', icon: 'disc' }
        ]
      }
    },
    [
      {
        id: 'cpu',
        label: 'Processor',
        words: ['cpu', 'processor', 'mainframe', '1401', 'ibm 1401', 'ibm 1401 cpu', 'fourteen oh one', 'payroll'],
        tall: true,
        line: 'I B M introduced the fourteen oh one in nineteen fifty nine. A payroll program could turn hours worked into wages.'
      },
      {
        id: 'tape',
        label: 'Tape drive',
        words: ['tape', 'tape drive', 'reels', 'tapes', '2401', 'ibm 2401', 'ibm 2401 tape drive', 'twenty four oh one'],
        tall: true,
        line: 'This later drive stored records on magnetic tape. It belongs to the System three sixty era, which began in nineteen sixty four.',
        use: {
          on: 'Wind the reels',
          off: 'Stop the reels',
          onWords: ['wind the tape', 'spin the reels', 'run the tape drive'],
          offWords: ['stop the tape', 'halt the reels'],
          line: 'Watch the reels. To reach a record near the end, the tape has to pass all the earlier ones.'
        }
      },
      {
        id: 'reader',
        label: 'Card reader',
        words: ['reader', 'card reader', 'cards', 'punched cards', 'punch cards', '1402', 'ibm 1402', 'ibm 1402 card reader', 'fourteen oh two'],
        line: 'The fourteen oh two read holes punched in cards. It could read eight hundred cards a minute, or punch two hundred and fifty.'
      },
      {
        id: 'printer',
        label: 'Printer',
        words: ['printer', 'printout', 'paper', 'pay slip', 'pay slips', '1403', 'ibm 1403', 'ibm 1403 printer', 'fourteen oh three'],
        line: 'The fourteen oh three could print six hundred lines a minute. That’s ten lines in the time it takes to say one.'
      }
    ]
  ),
  gallery(
    {
      id: 'museum-1970s',
      label: '1970s · Who gets a computer?',
      title: 'Big and small',
      about: 'Compare a scientist’s supercomputer with a kit you could build at home.',
      guide: {
        hello: 'Welcome to the seventies. I’m {name}. Would you rather build a computer at home or share one with a whole laboratory?',
        setting:
          'The visitor can see a curved Cray-1, an Altair 8800 with an optional disk drive, an Apple II beside an IBM 5110 portable computer and a DEC VAX-11/780.',
        topics: [
          {
            id: 'portable',
            words: ['5110', 'ibm 5110', 'fifty one ten', 'ibm portable', 'portable', 'portable computer'],
            line: 'Beside the Apple is an I B M fifty one ten from nineteen seventy eight. Its tiny screen and keyboard traveled together.'
          },
          {
            id: 'story',
            words: stories,
            line: 'Imagine you run a shop. The rent goes up. With a spreadsheet, you can change one number and see how much profit is left.'
          },
          {
            id: 'quiz',
            words: questions,
            line: 'One of these computers curves around an empty space. How could that help a signal get somewhere faster?'
          },
          {
            id: 'answer',
            words: [...reveal, 'shorter wires', 'shorter cables', 'shorter distance'],
            line: 'The curve brings parts closer together. A signal takes less time to travel along a shorter wire.'
          }
        ],
        otherwise: 'This is a scripted tour. Ask about the Cray, run the program, or ask me for a story.',
        asks: [
          { label: 'Cray', ask: 'Show me the Cray', icon: 'screen' },
          { label: 'Altair', ask: 'How did you use the Altair?', icon: 'wrench' }
        ]
      }
    },
    [
      {
        id: 'cray',
        label: 'Cray',
        words: ['cray', 'cray one', 'cray 1', 'supercomputer', 'curve', 'curved machine'],
        tall: true,
        line: 'The Cray One arrived in nineteen seventy six. Its horseshoe shape kept wires short so signals could travel quickly.'
      },
      {
        id: 'altair',
        label: 'Altair',
        words: ['altair', '8800', 'altair 8800', 'kit', 'switches', 'disk drive', 'floppy disk'],
        line: 'The Altair kit made headlines in nineteen seventy five. You could enter instructions with switches. The disk drive was an extra.',
        use: {
          on: 'Run the program',
          off: 'Stop the program',
          onWords: ['run a program', 'start the program', 'try the switches'],
          offWords: ['halt the program', 'end the program'],
          line: 'Look at the lights. On the basic Altair, a row of lamps could show you a number in binary.'
        }
      },
      {
        id: 'apple',
        label: 'Apple Two',
        words: ['apple', 'apple ii', 'apple two', 'apple 2', 'spreadsheet', 'visicalc'],
        line: 'The Apple Two appeared in nineteen seventy seven. Two years later, VisiCalc turned its screen into a worksheet that could recalculate totals.'
      },
      {
        id: 'vax',
        label: 'Vax',
        words: ['dec', 'vax', 'vax 11', 'vax 11 780', 'dec vax 11 780', 'virtual memory', 'minicomputer'],
        tall: true,
        line: 'In nineteen seventy seven, Digital announced this Vax. Virtual memory let programs use more space than the machine had in physical memory.'
      }
    ]
  ),
  gallery(
    {
      id: 'museum-1980s',
      label: '1980s · Pixels and sound',
      title: 'Pixels and sound',
      about: 'Explore home graphics and music, a smaller VAX and a mouse on a desktop.',
      guide: {
        hello: 'It’s the eighties. I’m {name}. Would you like to make a tune, draw a picture or try a mouse?',
        setting:
          'The visitor can see a Commodore 64, a Commodore Amiga 500, a DEC MicroVAX II and the original Apple Macintosh.',
        topics: [
          {
            id: 'story',
            words: stories,
            line: 'Imagine making a game after school. A friend draws a tiny spaceship. You have to make it move and give it a sound.'
          },
          {
            id: 'quiz',
            words: questions,
            line: 'One computer here has a number in its name that tells you how much memory it came with. Which one?'
          },
          {
            id: 'answer',
            words: [...reveal, 'sixty four kilobytes', '64 kilobytes'],
            line: 'The Commodore sixty four came with sixty four kilobytes of memory. Part of that had to hold the picture on the screen.'
          }
        ],
        otherwise: 'This tour is scripted. Ask about the Macintosh, start the demo, or ask me for a story.',
        asks: [
          { label: 'Amiga', ask: 'Show me the Amiga', icon: 'screen' },
          { label: 'Music', ask: 'How did people make music?', icon: 'music' }
        ]
      }
    },
    [
      {
        id: 'c64',
        label: 'Commodore',
        words: ['commodore', 'commodore 64', 'c64', 'c 64', 'sixty four', 'sound chip', 'music', 'sid'],
        line: 'The Commodore sixty four brought sixty four kilobytes home in nineteen eighty two. Its sound chip could play three voices at once.'
      },
      {
        id: 'amiga',
        label: 'Amiga',
        words: ['amiga', 'amiga 500', 'commodore amiga 500', 'amiga five hundred', 'graphics', 'animation', 'demo'],
        line: 'Commodore brought out the Amiga five hundred in nineteen eighty seven. Its graphics and sound made it a favorite for games.',
        use: {
          hand: [-0.16, 0.84, 0.3],
          on: 'Start the demo',
          off: 'Stop the demo',
          onWords: ['play the demo', 'run the demo', 'show the animation'],
          offWords: ['end the demo', 'stop the animation'],
          line: 'Watch the screen change. If you were drawing each frame by hand, which parts could you reuse?'
        }
      },
      {
        id: 'microvax',
        label: 'Micro Vax',
        words: ['microvax', 'micro vax', 'vax', 'microvax ii', 'dec microvax ii', 'microvax two', 'processor board'],
        line: 'The Micro Vax Two arrived in nineteen eighty five. Digital put its processor on a single board. Think of the space that saved.'
      },
      {
        id: 'mac',
        label: 'Macintosh',
        words: ['macintosh', 'original macintosh', 'apple macintosh', 'mac', 'mouse', 'icons', 'desktop'],
        line: 'This is the Macintosh of nineteen eighty four. Instead of typing a file name, you could point at its picture and click.'
      }
    ]
  ),
  gallery(
    {
      id: 'museum-1990s',
      label: '1990s · Going online',
      title: 'Going online',
      about: 'Trace a web page from a server at CERN to the family phone line.',
      guide: {
        hello: 'Welcome to the nineties. I’m {name}. A web page needs a place to live and a way to reach you. Shall we find both?',
        setting:
          'The visitor can see a NeXT workstation like the first web server at CERN, a Pentium PC with a modem and browser, an iMac G3 and an IBM ThinkPad with a CD-ROM drive.',
        topics: [
          {
            id: 'story',
            words: stories,
            line: 'Imagine waiting for a picture to load. Someone needs to make a call. With one phone line, do you stay online or hang up?'
          },
          {
            id: 'quiz',
            words: questions,
            line: 'Your train is leaving and there’s no phone line. How could you take an entire encyclopedia along on your laptop?'
          },
          {
            id: 'answer',
            words: [...reveal, 'on a disc', 'compact disc'],
            line: 'Bring it on a compact disc. You can read it anywhere, but the information stays as it was when the disc was made.'
          }
        ],
        otherwise: 'This is a scripted tour. Ask about the first website, the modem or the laptop.',
        asks: [
          { label: 'First website', ask: 'Show me the first website', icon: 'book' },
          { label: 'Dial up', ask: 'What did a modem do?', icon: 'screen' }
        ]
      }
    },
    [
      {
        id: 'next',
        label: 'NeXT workstation',
        words: ['next workstation', 'next computer', 'workstation', 'server', 'first website', 'first web page', 'cern', 'tim berners lee'],
        line: 'By the end of nineteen ninety, Tim Berners-Lee had a browser and server running at Cern on a machine like this. The first website explained the web itself.'
      },
      {
        id: 'pentium',
        label: 'Pentium PC',
        words: ['pentium', 'pentium pc', 'pc', 'modem', 'dial up', 'phone line', 'browser'],
        line: 'Intel introduced the Pentium in nineteen ninety three. On a setup like this, a modem dialed over the phone line and a browser displayed the page.'
      },
      {
        id: 'imac',
        label: 'iMac',
        words: ['imac', 'i mac', 'imac g3', 'g3', 'g three', 'imac g three'],
        line: 'The first iMac arrived in nineteen ninety eight. The screen, computer and modem shared one case.',
        use: {
          hand: [0.273, 0.82, 0.222],
          on: 'Go online',
          off: 'Disconnect',
          onWords: ['connect to web', 'connect to the web', 'connect to the internet', 'get online'],
          offWords: ['go offline', 'disconnect from the web', 'hang up'],
          line: 'This is a simulation. A real browser would ask a server for the page and draw what came back.'
        }
      },
      {
        id: 'thinkpad',
        label: 'ThinkPad',
        words: ['thinkpad', 'think pad', 'ibm thinkpad', 'laptop', 'notebook', 'cd', 'cd rom', 'disc', 'cd drive'],
        line: 'In nineteen ninety four, I B M offered a ThinkPad with a built-in CD drive. A traveler could carry a library on a disc.'
      }
    ]
  )
]
