# A walk through four decades of computing

It’s Friday. A worker opens a pay slip and finds a shift missing. Where would you look first? Start with
the card in the 1960s room. By the last room, see if you can trace a web page back to its source just as easily.

## Visit with June

Open **1960s · The payroll room** in the [scene gallery](SCENES.md), or add `?env=museum` to the app address.
On the scripted tour, ask **“Give me a tour”** to visit four exhibits. Try **“Tell me a story”** for a scene from
everyday life, then **“Quiz me”** and **“What’s the answer?”**. The stories are imagined. The dates and equipment
notes below come from museums, manufacturers and contemporary documents.

Choose **Exhibits** to see the hardware up close on a flat screen. Move between exhibits with the arrows,
or pick a machine by name. Choose **Explain** to hear June. The Apple II and IBM 5110 share a table
and have separate buttons. **Room** brings back your previous view. Use the decade menu to start a new
conversation in another room, including the original Machine room and Bay 07. In Bay 07 try “What was a
payroll run like?” In the Machine room, first say “Put the spare reel on the tape shelf.” Once the desk
is clear, say “Take the time cards to the desk.” The [prop tests](../packages/core/src/components/scene/environment/scenes/props.node.test.ts)
exercise both moves. The [console tests](../apps/web/src/SceneConsole.dom.test.tsx)
cover the close-up controls. In a headset the camera stays with your head.

The sixteen stations show seventeen computers and peripherals. The new machines are original, simplified
Three.js models built in [the museum renderer](../packages/core/src/components/scene/environment/museum).
The visual references included the [retro computer collection](https://sketchfab.com/HansWurschd/collections/retro-computers-03c2ea2decb443f8aabaf2c5d8039a7e)
and [Cray-1](https://sketchfab.com/3d-models/cray-1-supercomputer-0ef677a2d6f04007a554b023126e6cb7).
The screen contents are illustrative. “Go online” changes a screen locally. It makes no request to a website.

The [museum tests](../packages/core/src/components/scene/environment/scenes/museum.node.test.ts) check these
prompts, each stop and the start and stop commands below. The [scene tests](../packages/core/src/components/scene/environment/scenes/scenes.node.test.ts)
check the walking routes and the names you can use after “Show me”.

| Room address | Start the demonstration | Stop it |
| --- | --- | --- |
| `?env=museum-1960s` | Wind the reels | Stop the reels |
| `?env=museum-1970s` | Run the program | Stop the program |
| `?env=museum-1980s` | Start the demo | Stop the demo |
| `?env=museum-1990s` | Go online | Disconnect |

## 1960s · The payroll room

**How did a stack of cards become a stack of pay slips?**

IBM announced the **1401 processor** in October 1959. A **1402 card reader** could take in 800 cards a minute.
A payroll program could calculate wages from the hours on those cards. The original **1403 printer** could put
600 lines on paper each minute. How many lines would you see after ten seconds? [IBM’s history of the 1401](https://www.ibm.com/history/1401)
describes the three machines and how companies used them.

Ask June to wind the **2401 tape drive**. The reels belong to a later generation in this comparison.
The nine-track 2401 stored data for [System/360, introduced in 1964](https://www.ibm.com/history/system-360).
See [The Evolution of Magnetic Storage](https://archive.computerhistory.org/resources/access/text/2023/12/102803792-05-01-acc.pdf#page=6)
for the change in tape format.

## 1970s · Who gets a computer?

**If you could take one machine home, which would you choose?**

- Follow the curve of the **Cray-1**. Its shape shortened the wires between components, saving time as
  signals traveled through them. [Computer History Museum, 1976](https://www.computerhistory.org/timeline/1976/)
- The [Altair 8800 kit made the cover of a magazine in 1975](https://www.computerhistory.org/timeline/1975/).
  Look for the switches and lights, then the separate floppy drive. [MITS described its disk system in 1975](https://bitsavers.computerhistory.org/pdf/mits/8800/Altair_Computer_Report_1975.pdf#page=5).
- A shopkeeper could try a new rent figure in a spreadsheet and watch the totals change.
  The [Apple II arrived in 1977, followed by VisiCalc in 1979](https://www.computerhistory.org/revolution/personal-computers/17/300/1162).
  Beside it, ask **“What is the portable computer?”** The [IBM 5110 appeared in 1978](https://www.bitsavers.org/pdf/datapro/datapro_reports_70s-90s/IBM/M11-491-25_7805_IBM_5110.pdf#page=1)
  with a keyboard and a [five-inch screen](https://computermuseum.informatik.uni-stuttgart.de/ftp/ibm/ibm5110/SY31-0550-1_IBM5110_MaintenanceInformationManual_Jun1978.pdf#page=86).
- Digital announced the **VAX-11/780** in 1977. It used virtual memory to let programs address more space than
  the physical memory installed. [Datapro’s VAX-11/780 report](https://bitsavers.computerhistory.org/pdf/datapro/datapro_reports_70s-90s/DEC/M11-384-40_8004_DEC_VAX-11_780.pdf#page=1)

## 1980s · Pixels and sound

**You and a friend are making a game. What would you give the player to see, hear and control?**

- The **Commodore 64** came with 64 kilobytes of memory. Its sound chip had three independent voices.
  How many would you save for effects? [Commodore’s 1982 brochure](https://s3data.computerhistory.org/brochures/commodore.commodore64.1982.102646264.pdf#page=7)
- Start the **Amiga 500** demo. Watch for shapes that move while other parts of the picture stay still.
  The [Smithsonian’s Amiga entry](https://www.si.edu/object/commodore-amiga-500-microcomputer%3Anmah_834010)
  explains why its graphics and sound appealed to players in 1987.
- Remember the VAX in the previous room? By May 1985 Digital had introduced the **MicroVAX II** with a single
  processor board. [Digital’s timeline](https://archive.computerhistory.org/resources/text/DEC/dec.digital_%28DEC%29_timeline_1957-1997.102630354/timelinetext.htm)
- Look at the mouse beside the original **Macintosh**. Which parts of your game could you control by pointing?
  [The Computer History Museum’s 1984 Macintosh](https://www.computerhistory.org/revolution/artifact/303/1203)
  and [Apple’s illustrated guide](https://archive.computerhistory.org/resources/text/Apple/Apple.Macintosh.1984.102646178.pdf#page=14)
  show the desktop and input devices.

## 1990s · Going online

**Where does a web page live before you ask for it?**

Tim Berners-Lee had the first web browser and server running at CERN by the end of 1990.
A **NeXT workstation** hosted a site that explained the web itself.
[CERN’s history of the web](https://home.cern/science/computing/the-birth-of-the-web/short-history-web/)
describes the [first website](https://home.cern/science/computing/the-birth-of-the-web/).

Find the modem by the **Pentium PC**. Intel introduced the [Pentium processor in March 1993](https://www.intel.com/pressroom/kits/quickrefyr.htm).
A [dial-up modem](https://www.computerhistory.org/revolution/networking/19/371) used a telephone line.
What happened when someone else in the house needed to call a friend?

Try **“Go online”** on the **iMac G3**. June simulates a browser asking for a page.
[Apple’s original iMac specifications](https://support.apple.com/en-us/112281) list the August 1998 release,
display, processor and modem. Then imagine leaving the house. A traveler could still read an encyclopedia on
a CD-ROM with a laptop such as the [1994 IBM ThinkPad 755CD](https://www.os2museum.com/wp/ibm-thinkpad-755cd/).
What would it take to get a newer edition?
