# Build locally. No target connects to a device or publishes files.
.PHONY: all firmware docs headers simulator music test verify-music test-simulator
all: simulator

.PHONY: check-engine
check-engine:
	python3 src/tools/sizhu_engine.py

firmware headers test: check-engine

firmware:
	sh src/build.sh --release "$$(python3 web/target.py --build)"

docs:
	python3 src/tools/sizhu_catalog.py
	python3 web/music/index.py
	python3 web/instruments.py

headers:
	sh src/build.sh --headers-only --release "$$(python3 web/target.py --build)"

.PHONY: studio-wasm lesson-wasm music-packer
studio-wasm: headers
	sh web/sim/build.sh

lesson-wasm: headers
	python3 web/sound/compile.py

music-packer: headers
	sh web/music/compile.sh

simulator: studio-wasm lesson-wasm

music: simulator music-packer
	python3 web/music/render.py --verify

# Run the checks after a build. Keep time-intensive browser tests separate.
.PHONY: test-package test-host test-storage test-usb
test: test-simulator test-package test-host test-storage test-usb

test-package: check-engine
	python3 src/tests/sizhu_identity_test.py
	python3 src/tests/sizhu_engine_test.py
	sh src/tests/sizhu.sh package
	cd src && python3 tests/target_budget_test.py

test-host: check-engine test-smk37
	sh src/tests/sizhu.sh host

test-storage: check-engine
	sh src/tests/szp1_storage.sh

test-usb: check-engine
	sh src/tests/usb_stick.sh

test-simulator:
	node web/sim/core-test.cjs
	node web/sim/test.cjs
	node web/sim/studio.cjs
	node web/sim/compare.cjs
	node web/score.cjs

verify-music: music

.PHONY: rfm1
rfm1: headers
	python3 src/rfm1/build.py

.PHONY: smk37-elite smk37-pro
smk37-elite smk37-pro: headers
	python3 src/tools/build.py --$@

.PHONY: test-smk37
test-smk37:
	mkdir -p src/build
	$(CC) -std=c11 -O2 -Wall -Wextra -Werror -Wno-unused-function \
		-Isrc/firmware/hal/smk37 -Isrc/firmware/bsp/chip -Isrc/firmware/src \
		src/tests/smk37_test.c -o src/build/test-smk37
	src/build/test-smk37
	src/build/test-smk37 closed
	@set -e; for loader in 0 1; do \
		$(CC) -std=c11 -Wall -Werror -DFELUCCA_LOADER=$$loader \
		-Isrc/firmware/hal/smk37 -Isrc/firmware/bsp/chip src/tests/smk37_flash.c -o src/build/test-smk37-flash; \
		src/build/test-smk37-flash; \
	done
