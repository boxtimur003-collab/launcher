import { useState } from 'react';
import { cleanAbout, isValidAvatar } from './avatars';

export interface ProfileFields { avatar: string; about: string; }
export type ProfilePatch = Partial<ProfileFields>;

/** A missing draft field means the editor has not touched that server field. */
export function profileDraftView(current: ProfileFields, draft: ProfilePatch): ProfileFields {
  return { avatar: draft.avatar ?? current.avatar, about: draft.about ?? current.about };
}

export function setProfileDraftField(draft: ProfilePatch, current: ProfileFields,
  field: keyof ProfileFields, value: string): ProfilePatch {
  const next = { ...draft };
  if (value === current[field]) delete next[field];
  else next[field] = value;
  return next;
}

export function profileDraftPatch(current: ProfileFields, draft: ProfilePatch): ProfilePatch {
  const patch: ProfilePatch = {};
  if (draft.avatar !== undefined && draft.avatar !== current.avatar) patch.avatar = draft.avatar;
  if (draft.about !== undefined && cleanAbout(draft.about) !== current.about) patch.about = cleanAbout(draft.about);
  return patch;
}

/** Only pass explicitly present, validated profile fields to Firestore's updateDoc. */
export function normalizeProfilePatch(input: ProfilePatch): ProfilePatch {
  const patch: ProfilePatch = {};
  if (input.avatar !== undefined) {
    if (!isValidAvatar(input.avatar)) throw new Error('Этот аватар не подходит.');
    patch.avatar = input.avatar;
  }
  if (input.about !== undefined) patch.about = cleanAbout(input.about);
  return patch;
}

export function useProfileDraft(current: ProfileFields) {
  const [draft, setDraft] = useState<ProfilePatch>({});
  const values = profileDraftView(current, draft);
  const patch = profileDraftPatch(current, draft);
  return { ...values, patch, changed: Object.keys(patch).length > 0,
    setAvatar: (value: string) => setDraft(previous => setProfileDraftField(previous, current, 'avatar', value)),
    setAbout: (value: string) => setDraft(previous => setProfileDraftField(previous, current, 'about', value)),
  };
}
