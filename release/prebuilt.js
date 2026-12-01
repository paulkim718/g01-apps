#!/usr/bin/env node
'use strict';
/**
 * Writes native/<id>/prebuilt/: the tool as the mgu Store installs it from
 * this repository's tree (mgu-repo.json "components", kind "tool"). The
 * Store packs a tree tool from a folder whose component.json has no build
 * step and names each file, unit and drop-in "from" a committed file
 * (mgu-store native/mgu-updater/js/sources.js, packComponent); this folder
 * is that, made from the tool kit the release packer builds.
 *
 *   node release/prebuilt.js <id>...                   build each kit (its
 *       component.json "build", e.g. make target: Docker) and write prebuilt/
 *   node release/prebuilt.js <id> --kit <id@x.y.z.tgz>  from a kit built before
 *
 * prebuilt/component.json is the kit's (files, units and drop-ins by name,
 * as the deploy tool reads them), with "from" for each, without the kit's
 * sha256 (the Store reckons its own), and the source component.json's
 * catalog fields the kit leaves out (requires, uninstallable, license...).
 * prebuilt/SOURCE names the commit the native sources were at.
 * .github/workflows/native.yml runs it on main and commits the result.
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const cp = require('child_process');

const REPO = path.join(__dirname, '..');
const PACKER = path.join(REPO, 'release', 'tool_artifact.js');
// what the Store takes from component.json for its catalog entry, which a kit leaves out
const CATALOG_FIELDS = ['license', 'requires', 'optional', 'uninstallable', 'mguHmi', 'needs', 'provides', 'mguProvides', 'texts'];

function readJson(p) {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function run(cmd, args, opts) {
    const r = cp.spawnSync(cmd, args, Object.assign({ stdio: 'inherit' }, opts));
    if (r.status !== 0) {
        throw new Error(`${cmd} ${args.join(' ')} failed (${r.error ? r.error.message : r.signal || `exit ${r.status}`})`);
    }
}

function rmTree(p) {
    if (fs.existsSync(p)) {
        fs.readdirSync(p).forEach((n) => {
            const q = path.join(p, n);
            if (fs.lstatSync(q).isDirectory()) {
                rmTree(q);
            } else {
                fs.unlinkSync(q);
            }
        });
        fs.rmdirSync(p);
    }
}

function copyTree(from, to) {
    fs.mkdirSync(to, { recursive: true });
    fs.readdirSync(from).forEach((n) => {
        const a = path.join(from, n);
        const b = path.join(to, n);
        if (fs.statSync(a).isDirectory()) {
            copyTree(a, b);
        } else {
            fs.copyFileSync(a, b);
            fs.chmodSync(b, fs.statSync(a).mode & 0o777);
        }
    });
}

function buildKit(id, outDir) {
    const dir = path.join(REPO, 'native', id);
    const env = Object.assign({}, process.env);
    if (!env.SOURCE_DATE_EPOCH) {
        // the sources' last change, not the prebuilt commits': the same sources build the same bytes
        env.SOURCE_DATE_EPOCH = String(cp.execFileSync('git', ['log', '-1', '--format=%ct', '--', `native/${id}`,
            `:!native/${id}/prebuilt`], { cwd: REPO }).toString().trim() || '0');
    }
    run(process.execPath, [PACKER, path.relative(REPO, dir), '--out', outDir], { cwd: REPO, env });
    const c = readJson(path.join(dir, 'component.json'));
    return path.join(outDir, `${id}@${c.version}.tgz`);
}

function writePrebuilt(id, kit) {
    const dir = path.join(REPO, 'native', id);
    const src = readJson(path.join(dir, 'component.json'));
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'prebuilt-'));
    try {
        run('tar', ['xzf', kit, '-C', tmp]);
        const k = readJson(path.join(tmp, 'component.json'));
        if (k.id !== id || k.kind !== 'tool' || k.version !== src.version) {
            throw new Error(`${kit}: holds ${k.id}@${k.version}, not ${id}@${src.version}`);
        }
        const out = Object.assign({}, k, {
            files: (k.files || []).map((f) => ({ path: f.path, mode: f.mode, from: `files/${f.path}` })),
            units: (k.units || []).map((u) => Object.assign({}, u, { from: `units/${u.name}` }))
        });
        if (k.dropins !== undefined) {
            out.dropins = k.dropins.map((d) => Object.assign({}, d, { from: `dropins/${d.unit}.d/${d.name}` }));
        }
        CATALOG_FIELDS.forEach((f) => {
            if (out[f] === undefined && src[f] !== undefined) {
                out[f] = src[f];
            }
        });
        delete out.build;
        const pre = path.join(dir, 'prebuilt');
        rmTree(pre);
        fs.mkdirSync(pre);
        ['files', 'units', 'dropins'].forEach((d) => {
            if (fs.existsSync(path.join(tmp, d))) {
                copyTree(path.join(tmp, d), path.join(pre, d));
            }
        });
        fs.writeFileSync(path.join(pre, 'component.json'), JSON.stringify(out, null, 2) + '\n');
        let commit = '';
        try {
            commit = cp.execFileSync('git', ['log', '-1', '--format=%H', '--', `native/${id}`, ':!native/' + id + '/prebuilt'],
                { cwd: REPO }).toString().trim();
        } catch (e) {
            commit = '';
        }
        fs.writeFileSync(path.join(pre, 'SOURCE'), `${id}@${src.version} built from native/${id} at ${commit || 'an uncommitted tree'}\n`);
        console.log(`native/${id}/prebuilt: ${id}@${src.version}, ${out.files.length} files, ${out.units.length} units`);
    } finally {
        rmTree(tmp);
    }
}

function main(argv) {
    const ki = argv.indexOf('--kit');
    if (ki >= 0) {
        const ids = argv.slice(0, ki);
        if (ids.length !== 1 || !argv[ki + 1]) {
            throw new Error('usage: prebuilt.js <id> --kit <id@x.y.z.tgz>');
        }
        writePrebuilt(ids[0], path.resolve(argv[ki + 1]));
        return;
    }
    if (!argv.length) {
        throw new Error('usage: prebuilt.js <id>... | <id> --kit <id@x.y.z.tgz>');
    }
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'kits-'));
    try {
        argv.forEach((id) => writePrebuilt(id, buildKit(id, out)));
    } finally {
        rmTree(out);
    }
}

try {
    main(process.argv.slice(2));
} catch (e) {
    console.error(`prebuilt: ${e.message}`);
    process.exitCode = 1;
}
