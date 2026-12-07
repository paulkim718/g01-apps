# Changelog

## Unreleased

0.14.47 (g01-apps): CarPlay told 175x97 mm (20% more than 146x81); 0.14.46's 10% changed nothing.

0.14.46 (g01-apps): CarPlay told 162x90 mm (was 146x81) for the same 1152x640: its cards, text and map 10% smaller.

0.14.45 (g01-apps): safe area 400x594+376+14: the turn card 14 px higher (its top at cluster y 24); the arrival bar where it was.

0.14.44 (g01-apps): CarPlay told 1152x640 at 146x81 mm, safe area 400x580+376+28; `tex_size` 1152x640, `map_rect` 384,0,1152,640, `slot_crop` 32,160,1088,480: the turn card's top level with the gauges' tops (cluster y 38).

0.14.43 (g01-apps): CarPlay told 1152x608 at 146x77 mm; `tex_size` 1152x608, `map_rect` 384,32,1152,608 (ending at y 640), `slot_crop` 32,128,1088,480. A layer over BMW's gear letter (D, cluster y 660-702) makes the cluster blank a box in the tach; the map now ends above it.

0.14.42 (g01-apps): CarPlay told the safe area 400x648 at 376,24: the turn card 24 px lower in the picture, below "G01 map"'s top edge, which now starts with the picture (32 px down).

0.14.41 (g01-apps): CarPlay told 1152x688 at 146x87 mm again with the safe area 400x672 at 376,0; `tex_size` 1152x688, `slot_crop` 32,208,1088,480, `map_rect` 384,32,1152,688: on the panel the picture starts 32 px down, so "G01 map" has black above the turn card. 146x91 mm still reads as ours.

0.14.40 (g01-apps): CarPlay told the safe area 400x680 at 376,24, so the turn card starts 24 px down, clear of "G01 map"'s faded top edge.

0.14.39 (g01-apps): CarPlay told 1152x720 at 146x91 mm (the panel's full height) with the safe area 400x704 at 376,0; `tex_size` 1152x720, `map_rect` 384,0,1152,720, `slot_crop` 32,240,1088,480 (the map slot shows what it did, 32 px more of the turn card cut off). 146x87 mm still reads as ours.

0.14.38 (g01-apps): CarPlay told the safe area 400x672 at 376,0, centred in the picture (was 504x672 at 318,0): the turn card and the arrival-time bar, about as wide as the safe area, fit Cluster Themes' "G01 map" top and bottom columns.

0.14.37 (g01-apps): `slot_crop` (new): the part of each decoded picture the map shows on its own slot (and the HUD), cut by the scaling worker; a host's scene and the panel get the whole picture. CarPlay told 1152x688 at 146x87 mm (7.9 px/mm) with the safe area 504x672 at 318,0; `tex_size` 1152x688, `src_crop` empty, `slot_crop` 32,208,1088,480 (the slot shows what it did), `map_rect` 384,0,1152,688 (Cluster Themes' "G01 map" layout, all of it). 138x87 mm still reads as ours.

0.14.36 (g01-apps): 32 px more for the turn card, as a big card's bottom showed: CarPlay told 1088x688 at 138x87 mm with the safe area 504x672 at 286,0, and `src_crop = 1088x688:0,208,1088,480`; 138x83 mm still reads as ours.

0.14.35 (g01-apps): the turn card cropped off, the arrival-time bar kept: ShowUI asks for the URL with ETA again (carplay_locate.js `SHOWUI_WITH_CARD = true`; false gives 0.14.34's map alone), CarPlay told 1088x656 at 138x83 mm (7.88 px/mm) with the safe area 504x640 at 286,0, and `src_crop = 1088x656:0,176,1088,480` shows the bottom 1088x480 in the map slot, the card in the top 176 px cut off (CAR-ONLY: the card fitting there). The map-alone URL reads as `PATCHED OTHER`; 138x61 mm still reads as ours.

0.14.34 (g01-apps): ShowUI asks the phone for `maps:/car/instrumentcluster/map`, the map alone, so Apple Maps draws no turn card on the cluster map (CAR-ONLY); the URL with the card that earlier releases wrote reads as `PATCHED WITH ETA` and Patch replaces it. CarPlay told 138x61 mm again (188x83 mm drew blurry); 188x83 still reads as ours.

0.14.33 (g01-apps): CarPlay told 1088x480 at 188x83 mm (5.79 px/mm), so its turn card is drawn about 0.74x as tall, the size the squeezed 872x652 picture showed it, and the safe area 504x440 at 286,0, the card at the slot's top edge; 138x61 mm still reads as ours.

0.14.32 (g01-apps): GT3 dropped, the map back in the map slot: `tex_size` 1088x480, `map_rect` empty; CarPlay told 1088x480 at 138x61 mm with the safe area 504x430 at 286,10 (g01-cluster's, the turn card high); 111x83 mm still reads as ours.

0.14.31 (g01-apps): the map under Cluster Themes is drawn only under GT3's window and border, 524,0 872x652 (`map_rect`, `tex_size` 872x652), so BMW's cluster shows beside it; CarPlay told 872x652 at 111x83 mm (the same 7.86 px/mm), safe area 504x600 at 178,30 (the same place on the cluster).


0.14.31 (g01-apps): CarPlay's safe area is 504x600 at 286,30 (cluster x 702-1206, y 30-630), the height of the map under GT3 with a buffer, so the turn card sits at the top of the map. Its width and the text size are unchanged.


0.14.31 (g01-apps): the map under Cluster Themes ends at y 652, 5 px above BMW's drive-mode text: `map_rect` 416,0,1088,652, `tex_size` 1088x652, CarPlay told 1088x652 at 138x83 mm (138x84 and 138x61 mm are still known as this tool's own).


0.14.31 (g01-apps): CarPlay is told 138x84 mm with the 1088x660 picture (was 138x61 mm), the picture's own shape: the phone had drawn for pixels 1.37x taller than wide, stretching the map and flattening the turn banner. Geometries this tool wrote at 138x61 mm are still known as its own. patchd's status reports the physical size (`mm`).


0.14.30 (g01-apps): `map_rect` 416,0,1088,660 and `tex_size` 1088x660, CarPlay told 1088x660 with its safe area at 504x430+286+130: the map runs full height on the panel under Cluster Themes; without a theme the map slot shows it in its 1088x480.


## 0.14.29

The control takes `{"cmd":"start","target":"panel"}` and `"map"`, as Cluster Themes sends them: the cluster map moves onto the whole cluster under the theme's layers, or back to the map slot, from its newest picture, until the service restarts.

## 0.14.28

Back to the 1088x480 map (`tex_size`, `map_rect` empty) and CarPlay's raised safe area, 504x430 at 286,10, after the 1088x720 test showed a stretched map.

## 0.14.27

TEST: CarPlay is told the map is 1088x720 and the map fills the 1088x720 map slot scene (`tex_size`, `map_rect`); the safe area is 504x430 at 286,130.

## 0.14.26

CarPlay's guidance safe area starts at the top of the visible map (y 10 instead of 72), so the turn banner shows higher on the cluster.

New, off by default: `cluster_target = panel` draws the cluster map on the whole cluster, where `map_rect` can make it larger than the map slot (it covers the gauges there), and `tex_size` accepts up to 1920x720.

## 0.14.25

When the car's clock is behind the time the deploy tool last wrote the head unit's restart list (the clock was set back, or reset by a battery disconnect), CarPlay starts again after a crash, and Android Auto after it ends, instead of staying off until the next start.

## 0.14.24

On cold starts where the head unit's wall clock is set a few seconds into boot, boot recovery waits briefly for the clock before counting the previous start and arming the patch, so normal parked stops with no shutdown record stay recognised and do not remove a working CarPlay or Android Auto patch.

## 0.14.23

The cluster and HUD map flush late paced frames and idle frames on time on iDrive 7 instead of waiting for the next packet to arrive.

## 0.14.22

Maps on the cluster and HUD use less CPU, memory, and flash wear while streaming and idling, with faster HUD and hosted-map scaling, smaller installed binaries, and fixes for mismatched-size frames, hosted-map scaling warnings, and Save logs memory spikes.

## 0.14.21

The cluster and HUD map update with lower latency and less CPU and flash wear, and installing or updating patches runs faster and handles clock jumps more reliably.

## 0.14.20

Android Auto reads the copy of aapd.conf with the cluster geometry in
place of `/etc/aapd.conf` without a change to aapd's code, so an aapd
build whose path to that file looks different is no longer refused.
Android Auto is refused only where a part the map needs is not found;
an aapd build whose place to ask for the map again on reconnect is in a
form the patch does not know is patched without it. A downgrade to an
earlier release leaves Android Auto as it ships until that release plans
its own patch.

## 0.14.19

A car whose cluster coding cannot be read is patched as a car coded 7,
on trial. A car coded otherwise is not patched and its Status says why:
on a cluster coded 9 or 10 CarPlay and Android Auto show the map
themselves (`Built in`; an earlier patch of ours goes back so theirs
takes over), a car coded 0 has no cluster display, and on any other
cluster the map's slot, made for the one coded 7, does not fit. A patch
made for another coding than the car now reads is planned again at the
next head-unit start, and on such a car it goes. After a car software
update replaces CarPlay or aapd, they run as they ship until the next
install or Patch, which drops an earlier release's backup of the
replaced build and patches the new one.

Android Auto is patched on aapd builds without the place where the map
is asked for as the phone sets the cluster display up. There, the map
does not come back after the phone reconnects until a route starts it.

## 0.14.18

On a car not coded for the CarPlay cluster map, a map patch that CarPlay's
Patch button applied with a release before 0.11.0 stays on after updating;
it showed `Not supported on this car` until Patch was pressed again.

A patch stays on when the head unit goes off with no shutdown record (a
power cut, or a switch-off whose record was lost) and stays off 3 minutes
or more, also after a short drive; a patch that keeps the head unit
restarting is still removed. Save logs includes a log of how
each head-unit start was counted, kept across restarts.

## 0.14.17

While the map is not seen (the cluster showing other content in its
slot or the slot locked, the HUD giving way to BMW's lists, or the app
hosting it hiding it, also a cluster theme on a page without the map),
the head unit makes one map picture a second instead of one for every
frame and sends none, and the HUD map is not scaled. The phone's stream is
still decoded, so the map is back with its newest picture the moment it
is seen again; with the cluster-render released with it, that picture is
the first one the cluster draws.

## 0.14.16

A map setting the app saves for one driver profile goes into that
profile's settings only; one made for another driver than the one in use
is not saved. While any driver has own settings, a map setting from an
earlier Maps on cluster is not saved either: update the app. Settings
saved by earlier versions stay as they are.

## 0.14.15

The map service runs in the head unit's slice for standard services, level
with the HMI.

## 0.14.14

Android Auto: Patch, Remove patch, Zoom and the turn card take effect at
the next head-unit start (**Restart head unit**), so Android Auto's
touchscreen and iDrive controller keep working after them. Several can be
changed before that restart; changing one back to what already runs leaves
nothing waiting.

## 0.14.13

The patch and recovery services run in the head unit's slice for standard
services, and the journal keeper in its slice for background work, so none
of them takes CPU time ahead of the HMI.

## 0.14.12

The tests build with the cluster renderer's iDrive 7 log-level handling
left out, as the map feed test does not use it. Nothing changes on the car.

## 0.14.11

The map's frames go to the cluster renderer through shared memory where
the renderer takes them, which takes less CPU for each frame. The receive
and decode threads wait without waking while no stream comes.

## 0.14.10

The tests run at once: `make test` takes about a minute and a half instead
of about 18, with the same checks. Nothing changes on the car.

## 0.14.9

Building from source retries a failed package download and shows its
error.

## 0.14.8

The tests remove their temporary files and stop the processes they start
however a run ends, also when it fails or is interrupted.

## 0.14.7

CarPlay's cluster map works on cars where removing or updating
another CarPlay safe-area tool left `Changed by another tool`; restart the
head unit after updating.

## 0.14.6

Uses about 10 MB less of the head unit's memory: the diagnostic DLT
capture now runs inside the patch service instead of a service of its own.
Boot recovery and the journal keeper stay separate.

## 0.14.5

A cluster theme app that draws with layers only can show the map inside its
theme, under its frame and readouts, with a cluster-render release after 0.8.1. The
map goes back to its own place when the theme hides, ends it or exits.
The map's layer says it is the hosted map, so the theme's frame stays over
it. A host whose place the map cannot be drawn in leaves the map in its
own place. Nothing else changes.

## 0.14.4

The rollback and Android Auto tests pass when run side by side or on a busy
machine, and the rollback test also checks this version as the release it
becomes.

## 0.14.3

The patch checks the places it edits, not the whole file: a carplay or
aapd of a known version whose file differs only elsewhere, as on another
firmware image, gets the cluster map like any other. Save logs shows which
part of such a file differs.
A patch you removed with Remove patch stays removed after a car software
update too, until you press Patch. A version whose patch fails its own
check is not tried again at each head-unit start.

## 0.14.2

Installing or updating turns the CarPlay and Android Auto map patches on
by itself for every car software version it can check, with no Patch press
and no more `Untested version`; a version new to your car is removed again
by itself if the head unit then fails to start. A patch you removed stays
removed.

## 0.14.1

The Wi-Fi band test waits for each sample to finish, so it passes on a
busy machine too.

## 0.14.0

Android Auto: the cluster map starts at every connection, also after you
leave the car and get back in, without a route planned.

## 0.13.0

Android Auto's cluster map patch is applied in aapd's memory each time it
starts, as CarPlay's is: `/usr/bin/aapd` and `/etc/aapd.conf` stay as they
ship. Updating from an earlier version puts the original files back and
keeps the map, your zoom and turn-card settings included.

## 0.12.1

The rollback tests treat 0.11.0 and later as releases that patch CarPlay in
memory.
A map shown inside another app's scene on the cluster appears as soon as
its picture is ready, including when that app shows it again while the map
is still.

## 0.12.0

While another app's content on the cluster asks for upload bandwidth
(cluster-render's `others_fps`), the map runs at the lower frame rate it
asks for and makes no more pictures than that, and goes back to its own
rate when that app hides its content or exits.

## 0.11.0

CarPlay's cluster map patch is applied in CarPlay's memory each time it
starts, and `/usr/bin/carplay` stays as it ships: no write of the system
partition to patch, remove or recover it. Updating from an earlier version
puts the original file back and keeps the map, with at most one head-unit
restart; where CarPlay already runs the earlier patch, none.

## 0.10.12

The diagnostic journal is kept in memory and written to storage only around
failures and at shutdown, which greatly reduces writes to the head unit's
storage.

