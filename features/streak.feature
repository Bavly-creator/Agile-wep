Feature: Study streak and daily goal
  As a student I want a streak that grows only when I meet my daily goal,
  so that I stay motivated to study every day.

  Scenario: Streak grows when the daily goal is met on consecutive days
    Given my daily goal is 2 focus sessions
    And I completed 2 focus sessions 2 days ago
    And I completed 2 focus sessions 1 days ago
    And I completed 2 focus sessions today
    Then my current streak is 3 days

  Scenario: Goal not met yet today keeps yesterday's streak alive
    Given my daily goal is 2 focus sessions
    And I completed 2 focus sessions 1 days ago
    And I completed 1 focus sessions today
    Then my current streak is 1 days
    And today's goal is not met

  Scenario: Missing a full day resets the streak to zero
    Given my daily goal is 2 focus sessions
    And I completed 2 focus sessions 3 days ago
    And I completed 2 focus sessions 2 days ago
    Then my current streak is 0 days
    And my longest streak is 2 days

  Scenario: Interrupted sessions do not count towards the goal
    Given my daily goal is 2 focus sessions
    And I had 3 interrupted focus sessions today
    Then my current streak is 0 days
    And today's goal is not met

  Scenario: A new user has no streak
    Then my current streak is 0 days

  Scenario Outline: Daily goal must be between 1 and 12 sessions
    When I set my daily goal to <value>
    Then the goal is <outcome>

    Examples:
      | value | outcome  |
      | 1     | accepted |
      | 12    | accepted |
      | 0     | rejected |
      | 13    | rejected |
