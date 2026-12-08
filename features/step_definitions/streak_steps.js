const assert = require('node:assert');
const { Given, When, Then } = require('@cucumber/cucumber');

Given('my daily goal is {int} focus sessions', function (n) {
  assert.ok(Goals.setDailyGoal(n).success);
});

Given('I completed {int} focus sessions {int} days ago', function (count, days) {
  this.addSessions(days, count);
});

Given('I completed {int} focus sessions today', function (count) {
  this.addSessions(0, count);
});

Given('I had {int} interrupted focus sessions today', function (count) {
  this.addSessions(0, count, 'interrupted');
});

When('I set my daily goal to {int}', function (value) {
  this.result = Goals.setDailyGoal(value);
});

Then('my current streak is {int} days', function (expected) {
  assert.strictEqual(Streaks.calculate().currentStreak, expected);
});

Then('my longest streak is {int} days', function (expected) {
  assert.strictEqual(Streaks.calculate().longestStreak, expected);
});

Then("today's goal is not met", function () {
  assert.strictEqual(Streaks.calculate().isGoalMetToday, false);
});

Then('the goal is {word}', function (outcome) {
  assert.strictEqual(this.result.success, outcome === 'accepted');
});
