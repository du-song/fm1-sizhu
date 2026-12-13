# Build locally. No target connects to a device or publishes files.
.PHONY: all firmware docs headers simulator music installer pages test browser verify-music test-simulator
all: installer

# The web installer pins the published builds. Leave the candidate linked for tests.
firmware:
	cd src && ./build.sh --release 1.8.5-sz40
	cd src && ./build.sh --release 1.8.5-sz41
	cd src && ./build.sh --release sz0042

docs:
	python3 src/tools/sizhu_catalog.py
	python3 web/music/index.py

headers:
	sh src/build.sh --headers-only --release "$$(python3 web/target.py --build)"

simulator: headers
	sh web/sim/build.sh

music: headers
	sh web/music/compile.sh
	python3 web/music/render.py --verify

installer: simulator docs

# Both build the library. The pages target reuses an existing simulator.
installer pages: music
	python3 web/build.py

# Run the checks after a build. Keep time-intensive browser tests separate.
test: test-simulator
	python3 src/tests/sizhu_identity_test.py
	sh src/tests/sizhu.sh
	sh src/tests/szp1_storage.sh
	cd src && python3 tests/target_budget_test.py

test-simulator:
	node web/sim/test.cjs
	node web/sim/compare.cjs

browser:
	node web/test.cjs

verify-music: music
