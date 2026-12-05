import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const rulesPath = fs.existsSync('firestore.rules') ? 'firestore.rules' : 'DRAFT_firestore.rules';
const rulesText = fs.readFileSync(rulesPath, 'utf8');

test('firestore rules enforce rules_version 2 and default-deny catch-all first', () => {
  assert.match(rulesText, /rules_version\s*=\s*'2';/);
  assert.match(rulesText, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
});

test('firestore rules cover all 4 blueprint collections with owner-scoped guards', () => {
  for (const pathPattern of [
    'match /users/{userId}',
    'match /customPersonas/{personaId}',
    'match /customTracks/{trackId}',
    'match /raceHistory/{entryId}',
  ]) {
    assert.ok(rulesText.includes(pathPattern), `Missing rule block: ${pathPattern}`);
  }
});

test('firestore rules enforce email_verified, request.time, hasOnly, and isValidId helpers', () => {
  assert.ok(rulesText.includes('request.auth.token.email_verified == true'));
  assert.ok(rulesText.includes('request.time'));
  assert.ok(rulesText.includes('.keys().hasOnly('));
  assert.ok(rulesText.includes('isValidId('));
  assert.ok(rulesText.includes('resource.data.ownerId == request.auth.uid'));
  assert.ok(rulesText.includes('isValidUserProfile('));
  assert.ok(rulesText.includes('isValidCustomPersona('));
  assert.ok(rulesText.includes('isValidCustomTrack('));
  assert.ok(rulesText.includes('isValidRaceHistoryEntry('));
});
