// Three colour groups, nine categories. The map colours by group and puts the
// category's icon inside the dot.
export const GROUPS = {
  mob: 'Mob & unrest',
  crime: 'Violent crime',
  conflict: 'War & terror',
};
export const CATEGORIES = {
  mob_attack: { label: 'Mob attack / lynching', group: 'mob' },
  riot: { label: 'Riot / violent protest', group: 'mob' },
  clash: { label: 'Group clash', group: 'mob' },
  shooting: { label: 'Shooting', group: 'crime' },
  assault: { label: 'Killing / assault', group: 'crime' },
  sexual: { label: 'Sexual violence', group: 'crime' },
  kidnapping: { label: 'Kidnapping', group: 'crime' },
  bombing: { label: 'Bombing / terror', group: 'conflict' },
  war: { label: 'Armed conflict', group: 'conflict' },
};
