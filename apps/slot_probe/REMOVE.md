# Slot Probe: temporary, and how to take it out

A diagnostic for the instrument cluster's slots (2026-12-01). To remove it:

1. Delete this folder, `apps/slot_probe/`.
2. In `native/cluster-render/`, delete every block between `SLOT PROBE` and `END SLOT PROBE`:
   `src/dcsm2_port.cpp` (2 blocks), `src/settings.cpp` (1), `test/dcsm2_port_test.cpp` (1), and in
   `cluster-render.conf` the block that sets `targets = map,panel,hud,probe101,...,probe202` and the probe keys:
   put back `targets = map,panel,hud`.
3. `git grep -n "SLOT PROBE"` shows anything left. Add a line to `native/cluster-render/CHANGELOG.md`, bump
   cluster-render's version, push: `.github/workflows/native.yml` rebuilds `native/cluster-render/prebuilt/`.
4. On the car, uninstall Slot Probe in the mgu Store, and update cluster-render.
