/**
 * Offline field guide: short, plain-English cards kept inside the app so they open with
 * no signal. The words are Koro Maps' own, written to match widely taught Australian
 * first-aid and bush-safety practice; they are a guide, not a replacement for training
 * or for calling 000.
 */
import { SOS_CATEGORIES, type SosCategoryId } from './sos.ts';

export type GuideCategoryId = 'first-aid' | 'recovery' | 'bushfire' | 'survival';

export type GuideCategory = {
  id: GuideCategoryId;
  title: string;
  blurb: string;
};

export type GuideCard = {
  id: string;
  category: GuideCategoryId;
  title: string;
  summary: string;
  steps: string[];
  /** Things that make the injury or the situation worse. */
  donts?: string[];
  /** True when the card tells the reader to call 000 in its first steps. */
  call000: boolean;
  /** SOS preset this card belongs to, so the SOS screen can open it. */
  sos?: SosCategoryId;
  /** Short extra note (when to get help, what to carry). */
  more?: string;
};

export const GUIDE_CATEGORIES: GuideCategory[] = [
  { id: 'first-aid', title: 'First aid', blurb: 'Bites, bleeding, head knocks, breaks, heat and cold.' },
  { id: 'recovery', title: 'Recovery and the track', blurb: 'Bogged cars, winching, bike repairs, map and compass.' },
  { id: 'bushfire', title: 'Bushfire and weather', blurb: 'Fire danger signs, sheltering in place, flash floods.' },
  { id: 'survival', title: 'Signalling and survival', blurb: 'Phone battery, whistles and mirrors, stay put or walk out, calling for help.' },
];

export const GUIDE_CARDS: GuideCard[] = [
  // ---------------------------------------------------------------- first aid
  {
    id: 'snake-bite', category: 'first-aid', title: 'Snake or funnel-web bite', call000: true, sos: 1,
    summary: 'Keep the person still and slow the venom with a pressure bandage. Call 000 first.',
    steps: [
      'Call 000. Keep the person lying down and as still as you can. Movement moves venom faster.',
      'Apply a broad pressure bandage over the bite, then keep wrapping up the whole limb as you would for a sprained ankle. It should be firm, not so tight that fingers or toes turn cold or blue.',
      'Splint the limb so it cannot move, using a stick, board or the other leg.',
      'Keep the limb at the same level as the body, not raised.',
      'Write down the time the bandage went on and stay with the person until help comes.',
    ],
    donts: [
      'Do not wash, cut, suck or squeeze the bite.',
      'Do not use a tourniquet, ice or electric shocks.',
      'Do not take off the bandage once it is on.',
      'Do not give the person food or alcohol.',
    ],
  },
  {
    id: 'bleeding', category: 'first-aid', title: 'Severe bleeding', call000: true,
    summary: 'Press hard on the wound and keep pressing. Call 000 for heavy or spurting blood.',
    steps: [
      'Call 000. Put on gloves if you have them.',
      'Press firmly on the wound with a clean cloth, dressing or garment.',
      'Keep the pressure on. If blood soaks through, add more layers on top. Do not take off the first layer.',
      'For heavy bleeding on an arm or leg that will not stop, and only if you cannot keep safe pressure on it, a tourniquet can be used above the wound. Write the time it went on.',
      'Lay the person down, keep them warm, and do not give them anything to eat or drink.',
    ],
    donts: ['Do not pull out an object stuck in the wound; press around it.', 'Do not keep lifting the dressing to look.'],
  },
  {
    id: 'concussion', category: 'first-aid', title: 'Head knock or concussion', call000: true, sos: 2,
    summary: 'Stop riding or driving. Call 000 if there is any red flag after a head injury.',
    steps: [
      'Stop the person riding or driving. Sit them somewhere safe and keep them still.',
      'Call 000 if they were knocked out, are confused, vomit more than once, have a seizure, slurred speech, weak arms or legs, a severe or worsening headache, or are hard to wake.',
      'If there are no red flags, watch them for 24 hours. Wake them every 2 hours and check they answer normally.',
      'Do not let them ride, drive, drink alcohol or train until a doctor says it is safe.',
      'Anyone who has been knocked out or hit their head hard should see a doctor, even if they feel fine.',
    ],
    donts: ['Do not give the person aspirin or painkillers until a doctor has checked them.'],
  },
  {
    id: 'fractures', category: 'first-aid', title: 'Suspected broken bone or dislocation', call000: true,
    summary: 'Keep the injured part still in the position found. Call 000 for a bent limb or a broken thigh or hip.',
    steps: [
      'Do not try to straighten the limb or push a joint back in.',
      'Support it as it lies, with padding, a sling or a splint that passes the joints above and below.',
      'Check fingers or toes for warmth and colour. Loosen the bandage if they turn pale, cold or numb.',
      'For swelling, put a cold pack wrapped in cloth on for 15 to 20 minutes.',
      'Call 000 for a broken thigh or hip, a bent limb, a wound over a bone, a limb that is cold or blue, or a suspected neck or back injury.',
    ],
    donts: ['Do not give food or drink in case the person needs surgery.', 'Do not move someone with a suspected neck or back injury unless they are in danger.'],
  },
  {
    id: 'heatstroke', category: 'first-aid', title: 'Heatstroke or heat exhaustion', call000: true, sos: 5,
    summary: 'Cool the person fast. Call 000 if they are confused, faint or vomiting.',
    steps: [
      'Move the person to shade, take off extra clothing and give them room to cool.',
      'Call 000 if they are confused, faint, vomiting, have hot skin or a fast pulse. Heatstroke can kill.',
      'Cool them at once: wet cloths on the skin, fan them, and ice packs or cold towels at the neck, armpits and groin.',
      'If they are fully awake, give small sips of water. Do not give drinks to anyone who is drowsy or confused.',
      'Keep cooling until help arrives. If symptoms return, get medical help.',
    ],
    donts: ['Do not give alcohol or drinks with caffeine.', 'Do not leave them alone in a hot car or tent.'],
  },
  {
    id: 'hypothermia', category: 'first-aid', title: 'Cold and hypothermia', call000: true,
    summary: 'Get out of the wind and wet, insulate, warm slowly. Call 000 if shivering stops or speech slurs.',
    steps: [
      'Move out of wind and rain. Get them off the cold ground.',
      'Remove wet clothes and replace them with dry layers, including a beanie and gloves.',
      'Insulate the whole body, including the head and neck, with blankets, sleeping bags or spare clothes.',
      'Give warm sweet drinks only if they are fully awake and able to swallow. Never give alcohol.',
      'Call 000 if they are confused, slurring, drowsy or have stopped shivering. Handle them gently and avoid rubbing the limbs.',
    ],
    donts: ['Do not warm them fast with hot showers or hot packs directly on the skin.', 'Do not let them walk if they are unsteady.'],
  },

  // ---------------------------------------------------------------- recovery
  {
    id: 'bogged', category: 'recovery', title: 'Bogged or stuck 4WD', call000: false, sos: 3,
    summary: 'Lower the tyres, clear the wheels, and use gentle throttle. Keep everyone clear of a winch rope.',
    steps: [
      'Stop and select park. Check that no one is hurt and that the car is on stable ground.',
      'Let the tyres down in steps, for example to 20 psi then 15 psi, while watching the tyre and rim. A soft tyre spreads out and grips better.',
      'Clear mud, sand or snow from around the wheels and under the body. Do not burn the clutch or spin the wheels.',
      'Place recovery boards, branches or rocks in front of the tyres in the direction you want to go.',
      'Drive out slowly with steady light throttle. Keep the wheels straight.',
      'If you winch, follow the winching card in this guide before you pull.',
    ],
    donts: ['Do not use a tow ball or tie-down point for a recovery pull.', 'Do not let anyone stand in front of or behind the car while it is being pulled.'],
    more: 'After letting tyres down, pump them back up before you drive on the highway.',
  },
  {
    id: 'winching', category: 'recovery', title: 'Winching safely', call000: false,
    summary: 'Rated points only, dampen the rope, and keep everyone out of the line of fire.',
    steps: [
      'Use only rated recovery points bolted to the chassis. Never attach a strap or winch rope to a tow ball.',
      'Use rated shackles and a tree trunk protector around the anchor.',
      'Put a dampener (a towel, pack or winch blanket) over the middle of the rope.',
      'Keep everyone at least 1.5 times the rope length away from the winch and anchor. Never stand in line with the rope.',
      'Make sure no one is near the rope or fairlead. Wear gloves, and keep hands clear of the fairlead when guiding the rope.',
      'After each pull, check the rope, shackles and anchor for damage.',
    ],
    donts: ['Do not winch across the side of a car or use a snatch block that is not rated for the load.', 'Do not step over a tight rope.'],
  },
  {
    id: 'bike-chain', category: 'recovery', title: 'Broken or dropped bike chain', call000: false,
    summary: 'Take off the damaged link, fit a quick link, or shorten the chain to ride in a middle gear.',
    steps: [
      'Stop somewhere safe, off the trail and away from traffic.',
      'Find the damaged link. Use a chain tool to push the pin out and remove it.',
      'Fit a quick link of the right speed for your chain and push it shut, or shorten the chain and join it with the quick link.',
      'Spin the cranks by hand to check the chain runs through the derailleur.',
      'If the derailleur hanger is bent, straighten it with a hanger tool or bend it gently back, then test the shifting. If it will not shift, ride in one gear or walk out.',
    ],
    donts: ['Do not ride a chain with a stiff link or a pin that is not pushed fully in.'],
    more: 'Carry a chain tool, a quick link, a spare hanger and a strong tyre lever on every long ride.',
  },
  {
    id: 'tubeless-plug', category: 'recovery', title: 'Tubeless tyre plug (MTB)', call000: false,
    summary: 'Ream the hole, push in a sticky plug, and pump the tyre up.',
    steps: [
      'Find the hole and take out the thorn or stone. Clear some air with the valve at the top.',
      'Push the reamer into the hole to roughen it, following the angle of the hole.',
      'Thread a sticky plug into the fork tool so that half of it shows. Push it into the hole and pull the tool straight out.',
      'Inflate with a pump or CO2. The plug seals as the tyre seats, and the sealant spreads as you spin the wheel.',
      'If it still leaks, fit a tube. If you have no tube, walk out on the flat.',
    ],
    donts: ['Do not use a plug for a big tear or a cut next to the rim; fit a tube instead.'],
  },
  {
    id: 'compass-contours', category: 'recovery', title: 'Compass and contours without signal', call000: false, sos: 4,
    summary: 'Hold the phone compass flat and read the contour shapes to find a ridge, a gully or a steep slope.',
    steps: [
      'Open the map. Hold the phone flat, away from cars, metal and magnets, and check that the compass points the same way as the north line on the map.',
      'Contour lines join points at the same height. Close lines mean steep ground; far apart lines mean flatter ground.',
      'A contour that makes a V pointing uphill is a spur (a ridge). A V pointing downhill is a gully, where water runs.',
      'Count the gaps between contours and check the map legend for the contour interval to judge how far you have climbed.',
      'Pick a catching feature ahead of you, such as a road, creek, fence or ridge, and walk to it. Check your direction every few minutes.',
    ],
    donts: ['Do not rely on a phone compass after it has been near a magnet or a car speaker.', 'Do not walk downhill in a straight line hoping to find a town; follow a feature.'],
  },

  // ---------------------------------------------------------------- bushfire and weather
  {
    id: 'fire-danger', category: 'bushfire', title: 'Bushfire danger signs', call000: true,
    summary: 'Smoke, ash, embers or a glow with no fire trucks near: call 000 and leave early.',
    steps: [
      'Before a trip, check the Fire Danger Rating and whether it is a Total Fire Ban day for the area.',
      'Watch for: the smell of smoke, falling ash or embers, a glow on the horizon, animals moving fast, and a sudden wind change on a hot day.',
      'If you see smoke or fire with no fire crews or aircraft nearby, call 000.',
      'Leave early for the nearest town, along a road away from the fire. Roads can close quickly.',
      'On a day of Extreme or Catastrophic fire danger, do not travel into bushfire-prone country at all.',
    ],
    donts: ['Do not wait for a warning before you leave if you feel unsafe.', 'Do not drive past a closed road or into smoke.'],
  },
  {
    id: 'shelter-fire', category: 'bushfire', title: 'Caught by fire: shelter in place', call000: true,
    summary: 'Leave early if you can. If you cannot, shelter in a building and cover your skin.',
    steps: [
      'If there is time and a safe road, leave early. If the fire is already close, do not run from it in the open.',
      'Get inside a building if there is one. A car is a last resort only if no building is near.',
      'Close all windows, doors and vents. Move away from windows and take water with you.',
      'Cover your skin with wool or cotton clothing and a blanket. Stay in one room with two ways out.',
      'After the fire front passes, go out to burnt or open ground and stay there. Call 000 if you have not already.',
    ],
    donts: ['Do not try to outrun a fire front on foot or on a loose track.', 'Do not shelter in a water tank or creek if you have a building or a car.'],
  },
  {
    id: 'flash-flood', category: 'bushfire', title: 'Flash flood', call000: true,
    summary: 'Never walk or drive through moving water. Go to high ground.',
    steps: [
      'Do not drive, ride or walk through water moving faster than a slow walk, or deeper than your knees. Thirty centimetres of moving water can float a small car.',
      'Go to higher ground and stay there until the water falls.',
      'Keep away from creek crossings, causeways and riverbanks in heavy rain.',
      'If the phone has no signal, stay on high ground and share your position when you can.',
      'Call 000 if someone is swept away or the water is rising fast.',
    ],
    donts: ['Do not camp in a dry creek bed when rain is forecast.', 'Do not cross a flooded road; you cannot see where the road has gone.'],
  },

  // ---------------------------------------------------------------- signalling and survival
  {
    id: 'emergency-call', category: 'survival', title: 'Calling 000 with weak signal', call000: true, sos: 6,
    summary: 'Call 000, or 112 if the call will not connect. Move to higher open ground. An emergency call can use any carrier\'s towers.',
    steps: [
      'Call 000. Tell them your state, how many people are hurt, and your position. Ask for ambulance, police or fire as needed.',
      'If 000 does not connect, try 112. It works on any GSM phone in Australia.',
      'An emergency call can use any carrier\'s towers, but the phone still needs some signal. Move to high, open ground or a ridge and try again.',
      'If a call fails, send your SOS message or code as a text. Texts can get through when a call will not.',
      'On an iPhone 14 or newer there is Emergency SOS via Satellite in Australia when there is no tower and the sky is clear. Follow the screen prompts.',
    ],
    donts: ['Do not keep the phone against your ear on a failed call; it drains the battery fast. Use speaker or try again from higher ground.', 'Do not turn the phone off and on repeatedly; it uses a lot of battery searching for towers.'],
    more: 'Give the operator your coordinates from the SOS screen; they are more useful than a track name.',
  },
  {
    id: 'battery', category: 'survival', title: 'Make the phone battery last', call000: false,
    summary: 'Dim the screen, turn on low power mode, and stop the phone searching for towers.',
    steps: [
      'Lower the screen brightness to the minimum and use dark mode.',
      'Turn on low power mode. If there is no coverage, turn on airplane mode and check the screen only every so often.',
      'Close apps and stop music, maps and tracking unless you need them.',
      'Send one short text with your position instead of trying to call.',
      'Keep the phone warm and dry; cold cuts battery life fast. Carry a charged power bank.',
    ],
    donts: ['Do not leave the screen on while you wait.', 'Do not keep the phone where it is wet or in direct sun.'],
  },
  {
    id: 'signal', category: 'survival', title: 'Signal with a whistle and a mirror', call000: false,
    summary: 'Three of anything means SOS. A whistle, mirror or torch carries further than your voice.',
    steps: [
      'Three of any signal (three whistle blasts, three shouts, three flashes) mean SOS. Answer a rescuer with two.',
      'A whistle carries much further than your voice and does not wear you out. Blow when you hear people or engines.',
      'In sunlight, flash a mirror or the phone screen towards a plane, car or distant person.',
      'At night or in smoke, use a torch or phone light. Wave it in threes.',
      'Stay in open, visible ground. A person standing still is easier to find than someone walking.',
    ],
    donts: ['Do not light a fire to signal on a Total Fire Ban day.'],
  },
  {
    id: 'stay-put', category: 'survival', title: 'Stay put or walk out', call000: false, sos: 4,
    summary: 'Stay near the last known place unless you have a safe, known route and enough water.',
    steps: [
      'Stay put unless you have a clear, safe route to help. It is easier to find someone who stayed near the last known position.',
      'Walk out only if you know the way, have water, the weather is not dangerous, and you told someone your plan.',
      'Before you move, share your position with the SOS code and leave a note in the car.',
      'If you walk, follow a road, creek or ridge, leave marks at turns, and check your heading every few minutes.',
      'Turn back before dark if you have not reached a landmark. Keep some water for the return.',
    ],
    donts: ['Do not split up a group; keep everyone together and one person in charge of the phone.'],
  },
];

const CARD_BY_ID = new Map(GUIDE_CARDS.map((c) => [c.id, c]));

export function guideCard(id: string): GuideCard | null {
  return CARD_BY_ID.get(id) ?? null;
}

export function guideCardsFor(category: GuideCategoryId): GuideCard[] {
  return GUIDE_CARDS.filter((c) => c.category === category);
}

/** The field guide card that goes with an SOS category: its named card first, else any card tagged with that preset. */
export function guideForSos(category: SosCategoryId): GuideCard | null {
  const preset = SOS_CATEGORIES.find((c) => c.code === category);
  const named = preset ? CARD_BY_ID.get(preset.guideId) : undefined;
  return named ?? GUIDE_CARDS.find((c) => c.sos === category) ?? null;
}

export const GUIDE_BOOKMARKS_KEY = 'michi.guide.bookmarks.v1';

/** Reads saved card ids, dropping anything that is not a card in this guide. */
export function parseGuideBookmarks(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const value of raw) {
    if (typeof value === 'string' && CARD_BY_ID.has(value) && !out.includes(value)) out.push(value);
  }
  return out;
}

export function toggleGuideBookmark(list: string[], id: string): string[] {
  if (!CARD_BY_ID.has(id)) return list;
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
}
