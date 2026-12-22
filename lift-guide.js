// How-to for each lift (Coach C spec, 13 Dec 2026: /mnt/project-files/lift-pages/coach-spec.md §3). Keys: exercise name in lower case,
// without " (one arm)" / " (one leg)" / grip suffixes. Used by web/lift-page.js.
"use strict";
(function (root) {
  const GUIDE = {
    "machine chest press": {
      display: "Machine Chest Press",
      trains: "Chest · helps: front shoulders, triceps",
      setup: "Seat so the handles line up with mid-chest. Back flat on the pad, feet flat.",
      cues: [
        "Shoulder blades back and down before the first rep.",
        "Press forward until arms are almost straight, don't lock hard.",
        "Lower slowly (2-3 s) until hands are just in front of the chest.",
        "Keep wrists stacked over elbows.",
      ],
      mistakes: [
        "Seat too high (handles at the neck) strains the shoulders.",
        "Shoulders rolling forward at the end.",
        "Bouncing out of the bottom.",
      ],
      safety: "Machines are safe to push near failure alone; still stop 1-2 reps short on the main sets.",
      // The owner 13 Dec: he presses one arm across the body, sitting side-on
      one: "Sit side-on: working shoulder close to the backrest, almost touching it, free hand braced on the seat. Press across your body toward the opposite shoulder, squeeze the chest at the end. Keep the working shoulder down and back; don't twist the torso.",
    },
    "incline smith press": {
      display: "Incline Smith Press",
      trains: "Upper chest · helps: front delts, triceps",
      setup: "Bench at about 30°, bar over your upper chest. Set the safety stops just above your chest at the bottom. Log only the plates you add, not the bar.",
      cues: [
        "Shoulder blades back and down, feet flat.",
        "Lower under control to the upper chest, press straight up.",
        "Stop 1-2 reps short; straight sets.",
      ],
      mistakes: [
        "Safety stops set too low.",
        "Bouncing off the chest.",
        "Counting the bar in the weight.",
      ],
    },
    "incline bench press": {
      display: "Incline Bench Press",
      trains: "Upper chest · helps: shoulders, triceps",
      setup: "Bench 30-45°. Set the safety arms just below chest height when the bar touches. Eyes under the bar, grip a bit wider than shoulders.",
      cues: [
        "Squeeze shoulder blades together and down, small arch, feet planted.",
        "Unrack with straight arms, bar over the upper chest.",
        "Lower to the upper chest in 2-3 s, elbows about 45-60° from the body.",
        "Press up and slightly back over the shoulders.",
      ],
      mistakes: [
        "Elbows flared straight out.",
        "Bar lowered to the neck or bouncing off the chest.",
        "Hips lifting off the bench.",
      ],
      safety: "Training alone: always set the safety arms, no collars so plates can be tipped off if stuck, stop with 2-3 reps left, straight sets only.",
    },
    "machine fly": {
      display: "Machine Fly",
      trains: "Chest · helps: front shoulders",
      setup: "Seat so handles are at chest height; arms out with a soft bend in the elbows.",
      cues: [
        "Keep the elbow bend fixed the whole set.",
        "Bring hands together in a hugging arc, squeeze 1 s.",
        "Open slowly until you feel a stretch across the chest, not further.",
      ],
      mistakes: [
        "Turning it into a press (bending and straightening elbows).",
        "Opening so far the shoulders take the strain.",
        "Shoulders shrugging up.",
      ],
    },
    "tricep cable pushdown": {
      display: "Tricep Cable Pushdown",
      trains: "Triceps · helps: forearms",
      setup: "High pulley, bar or rope. Stand close, slight forward lean, elbows at your sides.",
      cues: [
        "Elbows stay pinned to the ribs.",
        "Push down until arms are straight, squeeze.",
        "Let the hands come up to about chest height, slowly.",
      ],
      mistakes: [
        "Elbows drifting forward (turns into a lat move).",
        "Leaning the body weight onto the bar.",
        "Half reps at the bottom only.",
      ],
    },
    "assisted dip": {
      display: "Assisted Dip",
      trains: "Chest, triceps · helps: front shoulders",
      setup: "Set the assist weight (more kg = more help). Knees or feet on the pad, hands on the bars, arms straight.",
      cues: [
        "Slight forward lean, chest up.",
        "Lower until upper arms are level with the floor, no deeper.",
        "Push back up to straight arms without swinging.",
      ],
      mistakes: [
        "Going too deep (shoulder strain).",
        "Shoulders shrugging up to the ears.",
        "Bouncing at the bottom.",
      ],
      safety: "Any pain at the front of the shoulder: stop at a shallower depth or swap to a pushdown.",
    },
    "overhead tricep cable extension with bar": {
      display: "Overhead Tricep Cable Extension with Bar",
      trains: "Triceps · helps: shoulders",
      setup: "Low or mid pulley, bar. Face away, step forward into a split stance, bar behind the head, elbows pointing up/forward.",
      cues: [
        "Keep elbows still and fairly close.",
        "Straighten the arms fully, squeeze.",
        "Lower until you feel a stretch behind the upper arm.",
      ],
      mistakes: [
        "Elbows flaring wide.",
        "Arching the lower back to move the weight.",
        "Moving the elbows instead of the forearms.",
      ],
    },
    "cable lateral raise": {
      display: "Cable Lateral Raise",
      trains: "Side shoulders · helps: upper traps",
      setup: "Low pulley, one hand, cable crossing in front of the body (or behind), stand side-on.",
      cues: [
        "Lead with the elbow, slight bend.",
        "Raise to shoulder height, not higher.",
        "Lower slowly (2-3 s), keep tension at the bottom.",
      ],
      mistakes: [
        "Swinging the body.",
        "Shrugging (traps take over).",
        "Raising above shoulder height with the thumb up/back.",
      ],
    },
    "leg press": {
      display: "Leg Press",
      trains: "Quads, glutes · helps: hamstrings",
      setup: "Back and hips flat on the pad. Feet shoulder-width, mid-platform. Safety stops set so the sled can't come down past your deepest good rep.",
      cues: [
        "Unlock, then lower slowly until knees are near the chest without the hips curling off the pad.",
        "Push through the whole foot.",
        "Knees track over the toes.",
        "Stop just short of locking the knees.",
      ],
      mistakes: [
        "Lower back/hips rolling up at the bottom.",
        "Locking out hard.",
        "Knees caving in.",
      ],
      safety: "Alone: set the safety stops every time; stop 1-2 reps short.",
    },
    "single-leg leg press": {
      display: "Single-Leg Leg Press",
      trains: "Quads, glutes · helps: hamstrings",
      setup: "Same machine, lighter. One foot in the middle of the platform, other foot on the frame or floor.",
      cues: [
        "Start with the weaker leg, then match the reps on the stronger leg.",
        "Lower until the knee is near the chest, hips stay down.",
        "Knee in line with the toes.",
        "8-12 per leg, stop 1-2 short.",
      ],
      mistakes: [
        "Hip lifting or twisting.",
        "Going so deep the lower back rounds.",
        "Doing more reps on the strong leg.",
      ],
    },
    "lying leg curl": {
      display: "Lying Leg Curl",
      trains: "Hamstrings · helps: calves",
      setup: "Pad just above the heels, knees just off the bench edge. Hold the handles.",
      cues: [
        "Hips pressed down into the pad.",
        "Curl the heels up as far as you can, squeeze 1 s.",
        "Lower slowly to almost straight.",
      ],
      mistakes: [
        "Hips lifting off the bench.",
        "Swinging/jerking the weight.",
        "Cutting the bottom half short.",
      ],
      one: "Same, one leg; the other rests.",
    },
    "back extension": {
      display: "Back Extension",
      trains: "Lower back, glutes · helps: hamstrings",
      setup: "On the back-extension bench, at the angle your gym's bench is set to. Feet locked in.",
      cues: [
        "Set the pad just below your hips.",
        "Hinge at the hips with a neutral back.",
        "Come up until body is in a straight line, squeeze glutes.",
        "Don't go past straight.",
        "Hold a plate to your chest once every set reaches 12; when a held weight reaches 12 on every set, go 2.5 kg heavier.",
      ],
      mistakes: [
        "Over-arching at the top.",
        "Pad too high (can't hinge).",
        "Rushing down.",
      ],
    },
    "leg extension": {
      display: "Leg Extension",
      trains: "Quads · helps: hip flexors",
      setup: "Knee joint lined up with the machine's pivot. Pad on the lower shin. Back on the backrest.",
      cues: [
        "Straighten the legs fully, squeeze the quads 1 s.",
        "Lower slowly.",
        "Hold the handles to keep the hips down.",
      ],
      mistakes: [
        "Kicking the weight up.",
        "Butt lifting off the seat.",
        "Short reps at the top only.",
      ],
      one: "Same, one leg; good for fixing a weaker side.",
    },
    "calf raise (smith)": {
      display: "Calf Raise (Smith)",
      trains: "Calves · helps: ankle stabilisers",
      setup: "On the Smith machine: a step under the bar, balls of the feet on the edge, heels free. Log only the plates you add, not the bar.",
      cues: [
        "Lower the heels as far as you can, pause 1-2 s in the stretch.",
        "Rise as high as you can on the big toe.",
        "Knees straight but not locked.",
      ],
      mistakes: [
        "Bouncing.",
        "Bending the knees to help.",
        "Small range.",
      ],
    },
    "hanging leg raise": {
      display: "Hanging Leg Raise",
      trains: "Abs, hip flexors · helps: forearms, lats",
      setup: "Hang from a bar, arms straight, shoulders gently pulled down.",
      cues: [
        "Curl the pelvis up (tilt the hips), don't just lift the legs.",
        "Knees bent first; straight legs once 3×15 is easy.",
        "Lower slowly, no swinging.",
      ],
      mistakes: [
        "Swinging.",
        "Lifting the legs without rolling the hips.",
        "Dropping fast.",
      ],
    },
    "plate side bend (standing)": {
      display: "Plate Side Bend (standing)",
      trains: "Obliques, core",
      setup: "Stand tall, feet hip-width, one light plate held at your chest or hanging at one hip. Light weight: this is an extra, the main lift comes first.",
      cues: [
        "Bend straight sideways from the waist, don't lean forward or back.",
        "Lower slowly until you feel the side stretch, then squeeze that side to come back up.",
        "Hips and shoulders stay square, no twisting. Do all reps on one side, then the other.",
      ],
      mistakes: [
        "Too heavy, so the back does the work.",
        "Twisting or leaning forward.",
        "Bouncing out of the bottom.",
      ],
      safety: "Always stop 1-2 reps short, never to failure. Keep it light.",
    },
    "assisted pull-up": {
      display: "Assisted Pull-Up",
      trains: "Lats · helps: biceps, upper back",
      setup: "Set the assist (more kg = more help). Grip of the day: wide, neutral or chin-up. Knees on the pad.",
      cues: [
        "Start from a dead hang, pull the shoulders down first.",
        "Pull until the chin is over the bar, chest to the bar.",
        "Lower all the way slowly.",
      ],
      mistakes: [
        "Half reps (not straight at the bottom).",
        "Kicking.",
        "Chin poking forward.",
      ],
    },
    "cable row": {
      display: "Cable Row",
      trains: "Mid back · helps: lats, biceps, rear shoulders",
      setup: "Feet on the plate, knees slightly bent, sit tall.",
      cues: [
        "Pull the handle to the lower ribs, elbows close.",
        "Squeeze shoulder blades together, hold 1 s.",
        "Let the arms go long and the shoulders reach forward slightly on the way back, keep the back straight.",
      ],
      mistakes: [
        "Leaning back a lot to move the weight.",
        "Rounding the lower back.",
        "Shrugging.",
      ],
    },
    "chest-supported row": {
      display: "Chest-Supported Row",
      trains: "Mid back · helps: lats, biceps, rear shoulders",
      setup: "Set the pad at lower-chest height, chest on the pad, feet flat. The pad holds you up, so your lower back rests.",
      cues: [
        "Pull the handles to the lower ribs, elbows close.",
        "Squeeze shoulder blades together, hold 1 s.",
        "Let the arms go long on the way back, chest stays on the pad.",
      ],
      mistakes: [
        "Lifting the chest off the pad to move the weight.",
        "Shrugging.",
        "Jerking the handles.",
      ],
    },
    "wide-grip cable lat pulldown": {
      display: "Wide-Grip Cable Lat Pulldown",
      trains: "Lats · helps: biceps, rear shoulders",
      setup: "Thigh pad snug. Grip a bit wider than shoulders.",
      cues: [
        "Chest up, small lean back.",
        "Pull the bar to the upper chest, elbows down and back.",
        "Control the bar all the way up until arms are straight.",
      ],
      mistakes: [
        "Pulling behind the neck.",
        "Leaning far back (turns into a row).",
        "Swinging.",
      ],
    },
    "bent-over straight-arm lat pulldown": {
      display: "Bent-Over Straight-Arm Lat Pulldown",
      trains: "Lats · helps: triceps, core",
      setup: "High pulley, bar or rope. Step back, hinge forward, arms straight overhead toward the pulley.",
      cues: [
        "Arms stay straight (soft elbow).",
        "Sweep the bar down to the thighs by pulling with the lats.",
        "Squeeze 1 s, return slowly until arms are overhead.",
      ],
      mistakes: [
        "Bending the elbows (turns into a pushdown).",
        "Using the torso to swing.",
        "Shrugging.",
      ],
    },
    "kneeling straight-arm pulldown": {
      display: "Kneeling Straight-Arm Pulldown",
      trains: "Lats · helps: triceps, core",
      setup: "High pulley, bar or rope. Kneel on a pad facing the stack, back upright, arms straight overhead toward the pulley.",
      cues: [
        "Arms stay straight (soft elbow).",
        "Sweep the bar down to the thighs by pulling with the lats.",
        "Squeeze 1 s, return slowly until arms are overhead.",
      ],
      mistakes: [
        "Bending the elbows (turns into a pushdown).",
        "Leaning forward to swing the weight.",
        "Shrugging.",
      ],
    },
    "z-bar curl": {
      display: "Z-Bar Curl",
      trains: "Biceps · helps: forearms",
      setup: "Stand tall, grip the angled part of the bar, elbows at the sides.",
      cues: [
        "Curl up without the elbows moving forward much.",
        "Squeeze at the top.",
        "Lower slowly all the way down.",
      ],
      mistakes: [
        "Swinging with the hips.",
        "Elbows drifting forward.",
        "Short bottom range.",
      ],
    },
    "db twist curl": {
      display: "DB Twist Curl",
      trains: "Biceps · helps: forearms, brachialis",
      setup: "Dumbbells at the sides.",
      cues: [
        "Curl up with palms up.",
        "At the top, turn to a hammer grip (thumbs up).",
        "Lower slowly as a hammer curl.",
      ],
      mistakes: [
        "Swinging.",
        "Rushing the lowering (the slow hammer lowering is the point).",
        "Elbows moving forward.",
      ],
    },
    "military press": {
      display: "Military Press",
      trains: "Shoulders · helps: triceps, upper chest",
      setup: "Standing, bar on the front rack at collarbone height (set the rack so you unrack from just below shoulder height). Grip just outside the shoulders.",
      cues: [
        "Squeeze glutes and brace.",
        "Press straight up, move the head back then through once the bar passes the face.",
        "Finish with the bar over the mid-foot, arms straight.",
        "Lower under control to the collarbones.",
      ],
      mistakes: [
        "Leaning back a lot (lower-back strain).",
        "Bar drifting forward.",
        "Elbows behind the bar at the start.",
      ],
      safety: "Alone: if a rep stalls, step back and lower the bar to the rack or let it down to the front; stop 1-2 reps short.",
    },
    "archer cable pulls": {
      display: "Archer Cable Pulls (one arm)",
      trains: "Rear shoulders · helps: upper back, biceps",
      setup: "Cable at shoulder height, single handle. Stand side-on or facing it, arm straight toward the pulley.",
      cues: [
        "Pull the elbow back and out, like drawing a bow, to just behind the body.",
        "Squeeze the back of the shoulder and between the shoulder blades.",
        "Return slowly.",
      ],
      mistakes: [
        "Rotating the torso to help.",
        "Shrugging.",
        "Going too heavy for a clean squeeze.",
      ],
    },
    "high-cable wrist curl": {
      display: "High-Cable Wrist Curl (one arm)",
      trains: "Forearm flexors · helps: grip muscles",
      setup: "Cable at the top hole, single handle, arm at about 45°, palm facing up/toward you (your setup).",
      cues: [
        "Only the wrist moves.",
        "Let the wrist open to a stretch, then curl it down/in fully.",
        "Slow both ways.",
      ],
      mistakes: [
        "Moving the elbow or shoulder.",
        "Short range.",
        "Going too heavy (wrist pain).",
      ],
    },
    "low-cable reverse wrist curl": {
      display: "Low-Cable Reverse Wrist Curl",
      trains: "Forearm extensors · helps: grip muscles",
      setup: "Low pulley, bar, palms down. Forearms on the thighs or held steady, wrists past the knees.",
      cues: [
        "Lift the back of the hands up as far as you can.",
        "Pause, lower slowly.",
      ],
      mistakes: [
        "Lifting with the forearm/elbow.",
        "Very heavy weight with tiny range.",
      ],
      note: "Cable | Z-bar toggle; same cues with the Z-bar.",
    },
    "cable reverse curl": {
      display: "Cable Reverse Curl",
      trains: "Brachioradialis · helps: biceps, forearms",
      setup: "Low pulley, bar, palms down, elbows at the sides.",
      cues: [
        "Curl up keeping the wrists straight (not bent back).",
        "Squeeze at the top, lower slowly.",
      ],
      mistakes: [
        "Wrists dropping.",
        "Swinging.",
        "Elbows moving forward.",
      ],
      note: "Cable | Z-bar toggle; same cues with the Z-bar.",
    },
  };
  const ALIASES = {
    "machine shoulder press": "shoulder press machine",
    "leg curl (lying)": "lying leg curl",
    "tricep pushdown": "tricep cable pushdown",
    "assisted pull-up (wide)": "assisted pull-up",
    "assisted pull-up (neutral)": "assisted pull-up",
    "assisted pull-up (chin-up)": "assisted pull-up",
    "pull-up (assisted)": "assisted pull-up",
    "dip (assisted)": "assisted dip",
    "supported dips": "assisted dip",
  };
  // Coach C, 13 Dec eve (coach-spec.md §5): why each lift is in the plan + its role tag
  const WHY = {
      "machine chest press": [
          "Strength",
          "Your main pushing lift. It builds chest, front shoulders and triceps, and you can push it hard alone without a spotter."
      ],
      "incline bench press": [
          "Strength",
          "Builds the upper chest and shoulders, which fills out the top of your frame. It's your one free-bar press, so it also trains balance and control."
      ],
      "machine fly": [
          "Size",
          "Stretches and loads the chest with almost no shoulder or tricep help, so the chest grows without more pressing fatigue."
      ],
      "tricep cable pushdown": [
          "Size",
          "Triceps are most of your upper-arm size, and stronger triceps help both presses. Simple, joint-friendly volume."
      ],
      "assisted dip": [
          "Strength",
          "A bodyweight press that moves you toward full dips and then weighted dips, a good measure of strength for your size. Builds chest and triceps together."
      ],
      "overhead tricep cable extension with bar": [
          "Size",
          "Works the long head of the triceps in a stretch, which pushdowns miss. That part adds the most arm size."
      ],
      "cable lateral raise": [
          "Size",
          "Builds the side of the shoulders, which widens your frame. It's the quickest way to improve your shoulder-to-waist ratio."
      ],
      "leg press": [
          "Strength",
          "Your main leg lift. It builds quads and glutes about as well as squats, and you can push it safely alone."
      ],
      "single-leg leg press": [
          "Strength",
          "Trains each leg on its own, so a weaker side can't hide. Single-leg strength carries over best to stairs, sprints and quick changes of direction."
      ],
      "lying leg curl": [
          "Size",
          "Your only hamstring curl. It protects the knees and balances all the quad work, which matters for running, jumping and staying injury-free."
      ],
      "back extension": [
          "Posture & joints",
          "Your only hip-hinge move, since there are no deadlifts. It strengthens the lower back, glutes and hamstrings for posture and a back that holds up when you lift things."
      ],
      "leg extension": [
          "Size",
          "Grows the quads, especially the front of the thigh, with very little fatigue. Honestly a lower-value lift: nice to have next to the leg press, not essential."
      ],
      "calf raise (smith)": [
          "Size",
          "Calves help springiness and ankle strength, and they balance the look of your legs. Low priority for strength."
      ],
      "hanging leg raise": [
          "Core",
          "Builds the lower abs and hip flexors and grip strength while hanging. A strong core keeps you stable on heavy lifts and in quick movements."
      ],
      "assisted pull-up": [
          "Strength",
          "Your main pulling lift and the best test of strength for your size: the goal is bodyweight pull-ups, then added weight. It builds the lats that give the V-taper."
      ],
      "cable row": [
          "Strength",
          "Thickens the mid-back and balances all the pressing, which keeps the shoulders healthy and helps posture after desk days."
      ],
      "chest-supported row": [
          "Strength",
          "The same mid-back row with your chest on a pad, so the lower back rests and the back muscles do all the work."
      ],
      "wide-grip cable lat pulldown": [
          "Size",
          "Extra lat work at a load you can control. Wider lats are the other half of the V-taper."
      ],
      "bent-over straight-arm lat pulldown": [
          "Size",
          "Works the lats on their own without the biceps tiring first. Good for feeling the lats and growing them."
      ],
      "kneeling straight-arm pulldown": [
          "Size",
          "Works the lats on their own, kneeling so your back stays upright and your lower back is not loaded."
      ],
      "z-bar curl": [
          "Size",
          "The main biceps builder. The angled bar is easier on the wrists than a straight bar."
      ],
      "db twist curl": [
          "Size",
          "Hits the biceps on the way up and the forearm muscle (brachioradialis) on the slow hammer lowering. Arm size and grip in one move."
      ],
      "military press": [
          "Strength",
          "Your main overhead lift. It builds shoulders and triceps standing up, so it also trains your core to brace, and overhead strength carries into sports and everyday life."
      ],
      "archer cable pulls": [
          "Posture & joints",
          "Works the back of the shoulders and upper back, which balances all the pressing and helps pull the shoulders back. Good for a stiff desk-job neck and shoulders."
      ],
      "high-cable wrist curl": [
          "Grip & forearms",
          "Builds the forearm flexors for a stronger grip, which helps pull-ups, rows and carries, and fills out the forearms."
      ],
      "low-cable reverse wrist curl": [
          "Grip & forearms",
          "Trains the top of the forearm, which balances the wrist curls and can help prevent elbow pain. Low value on its own; it's here for balance."
      ],
      "cable reverse curl": [
          "Grip & forearms",
          "Builds the top of the forearm and the brachioradialis, which adds visible forearm thickness, plus some grip strength."
      ]
      ,"plate side bend (standing)": [
          "Core",
          "Trains the obliques at the sides of your waist, which helps keep the trunk steady under heavy lifts. A light extra between sets, never a main lift."
      ]
  };
  for (const [k, [tag, why]] of Object.entries(WHY)) if (GUIDE[k]) Object.assign(GUIDE[k], { tag, why });
  root.LIFT_GUIDE = GUIDE;
  root.LIFT_GUIDE_ALIASES = ALIASES;
})(typeof window !== "undefined" ? window : globalThis);
