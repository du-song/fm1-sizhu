"""Single-bow arrangements edited against the measured phrases.

Each row gives the step, destination MIDI pitch, bow velocity and articulation.
A negative articulation falls from that many semitones above the destination.
A positive one is the depth of an upward finger slide. "join" changes pitch
without restarting the bow. A zero pitch leaves space between phrases.
"""
SOLOS = {
    "02-二泉映月": [
        (0,73,80,-3), (2.5,76,91,"join"), (4,73,83,-3), (6.5,76,93,"join"),
        (9,78,96,14), (17,0,0,0),
        (18,81,89,22), (25,81,78,0), (26.75,76,85,0), (29,73,75,"join"),
        (30,73,81,-2), (32.75,76,89,12), (35,78,96,"join"), (36.5,76,88,0),
        (39.25,81,97,15), (41.5,78,90,"join"), (43.5,73,82,0), (45.25,76,88,"join"),
        (47,0,0,0), (49,73,78,-3), (53.75,76,86,19), (55.5,76,94,0),
        (58.5,81,91,10), (60,78,79,"join"), (63,0,0,0),
    ],
    "02-江河水": [
        (0,62,84,12), (5.25,65,94,"join"), (7.75,67,93,0), (9,70,80,0),
        (10,72,84,15), (13.25,74,85,"join"), (14.25,77,97,0), (18,0,0,0),
        (20,77,79,0), (21,79,87,"join"), (25.5,79,96,8),
        (30.25,77,77,0), (31.25,79,91,"join"), (32.25,81,92,"join"),
        (33.25,77,88,0), (37,74,80,-2), (40,72,80,"join"), (41.5,74,93,0),
        (44,77,98,18), (46.5,70,78,0), (47.75,77,90,0), (48.75,79,96,"join"),
        (50,77,82,0), (51,79,94,"join"), (52,82,101,18), (55,81,90,0),
        (56,79,86,"join"), (57,77,85,"join"), (58,81,93,12), (59,79,87,"join"),
        (60,77,79,"join"), (63,0,0,0),
    ],
    "02-病中吟": [
        (0,74,80,0), (1,71,83,-3), (9.25,69,76,"join"),
        (15.75,69,88,9), (20.5,71,94,"join"), (23.5,72,86,0), (25.5,69,78,0),
        (33,0,0,0), (34,76,82,19), (40.25,76,92,0), (42.5,78,95,"join"),
        (45,74,81,0), (47.5,74,86,0), (50,76,93,"join"),
        (58.25,79,85,14), (63,0,0,0),
    ],
    "41-河南小曲": [
        (0,71,88,-4), (4.5,71,93,0), (5.5,69,81,"join"),
        (6.5,66,90,0), (7.5,69,83,0), (8.5,71,94,"join"),
        (9.5,66,88,0), (10.5,69,83,0), (11.5,71,95,"join"),
        (12.5,66,90,0), (13.5,69,85,0), (14.5,71,93,"join"), (15.5,66,91,0),
        (16.5,76,96,12), (18,75,82,0), (19,76,86,"join"),
        (20,75,80,"join"), (21,76,93,0), (27,0,0,0),
        (28.25,80,93,16), (29.25,83,99,"join"), (30,80,85,"join"),
        (31,73,88,-3), (34,73,90,0), (39.25,71,73,0), (40,73,92,"join"),
        (42.25,76,98,12), (44,73,86,"join"), (47,73,92,0),
        (49.5,71,75,0), (50.5,73,87,"join"), (56,71,80,0),
        (57,73,92,"join"), (59.25,71,74,0), (60,73,81,"join"), (63,0,0,0),
    ],
}


def solo(row):
    score = SOLOS[row['key']]
    assert row['division'] == 2 and row['steps'] == 64
    lane = [[0, 0, 0, 0] for _ in range(64)]
    records = []

    def control(step, knob, value, lock=1):
        records.append((0, step, knob, value, lock))

    # The last field of a step slurs it into the following one. Mark the
    # last tie, not the initial attack, when a bow spans several steps.
    for i, (start, pitch, velocity, gesture) in enumerate(score):
        step = int(start + .5)
        end = int(score[i+1][0] + .5) if i+1 < len(score) else 64
        assert 0 <= step < end <= 64
        if not pitch:
            continue
        lane[step] = [pitch, velocity, round(16*(start-step)), 0]
        for j in range(step+1, end):
            lane[j][0] = -1
        if gesture == 'join':
            assert step and lane[step-1][0] and pitch != score[i-1][1]
            lane[step-1][3] = 1
        elif gesture < 0:
            # One descending half-cycle of a tempo-synced, unipolar sine.
            # The pitch lock ends at zero, leaving a steady target pitch.
            assert start == step and end-step >= 2
            for j in (step, step+1):
                control(j, 0, round(-gesture*16/3))
        elif gesture:
            control(step, 7, gesture)
        # Keep bow pressure between attacks. Limit left-hand movement on
        # short ornaments and ease off again at the end of a long draw.
        pressure = round(56 + .85*(velocity-80))
        control(step, 6, pressure, 0)
        if end-step >= 4:
            for j in range(step+2, end):
                control(j, 5, min(27, 11+5*(j-step-2), 10+6*(end-j)))
            control(end-1, 6, pressure-9)
    return lane, sorted(records)
