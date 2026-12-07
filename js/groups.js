/**
 * FocusPulse - Study Groups Module
 * Implements S11 (Create Group), S12 (Join with Code), S13 (Group Weekly Total).
 * Local study-group records. Group activity is calculated from locally recorded sessions.
 */

const Groups = {
  // Get all groups the current user belongs to
  getUserGroups() {
    const user = Storage.getCurrentUser();
    if (!user) return [];

    const allGroups = Storage.getData(STORAGE_KEYS.GROUPS, []);
    return allGroups.filter(g => g.members && g.members.some(m => m.id === user.id));
  },

  getGroupById(groupId) {
    const allGroups = Storage.getData(STORAGE_KEYS.GROUPS, []);
    const group = allGroups.find(g => g.id === groupId);
    return group ? { ...group, members: (group.members || []).filter(member => !String(member.id).startsWith('sim_')) } : null;
  },

  // S11: Create a study group with unique code
  create(name, description = '', targetWeeklyMinutes = 1200) {
    const user = Storage.getCurrentUser();
    if (!user) return { success: false, message: 'User not logged in.' };

    name = (name || '').trim();
    if (!name) {
      return { success: false, message: 'Group name cannot be empty.' };
    }

    const code = this.generateUniqueCode();

    const newGroup = {
      id: 'grp_' + Date.now(),
      name: name,
      code: code,
      description: description || 'Collaborative study space.',
      creatorId: user.id,
      createdAt: Utils.getLocalDateString(),
      weeklyChallengeTarget: parseInt(targetWeeklyMinutes, 10) || 1200,
      members: [
        {
          id: user.id,
          name: user.name,
          role: 'Team Lead / Creator',
          weeklyMinutes: 0
        }
      ]
    };

    const allGroups = Storage.getData(STORAGE_KEYS.GROUPS, []);
    allGroups.push(newGroup);
    if (!Storage.saveData(STORAGE_KEYS.GROUPS, allGroups)) {
      return { success: false, message: 'The study group could not be saved. Check available browser storage and try again.' };
    }

    // Evaluate badge
    if (window.Badges) Badges.evaluate(user.id);

    return { success: true, group: newGroup };
  },

  // Invite code such as "FP-7294" that no other group on this device already uses
  generateUniqueCode() {
    const used = new Set(Storage.getData(STORAGE_KEYS.GROUPS, []).map(group => group?.code));
    for (let attempt = 0; attempt < 200; attempt++) {
      const code = `FP-${Math.floor(1000 + Math.random() * 9000)}`;
      if (!used.has(code)) return code;
    }
    // All short codes taken: fall back to a longer one
    let code;
    do { code = `FP-${Math.floor(100000 + Math.random() * 900000)}`; } while (used.has(code));
    return code;
  },

  // Leave a group. If the creator leaves, the longest-standing member becomes the lead;
  // a group left with no real members is removed.
  leave(groupId) {
    const user = Storage.getCurrentUser();
    if (!user) return { success: false, message: 'User not logged in.' };
    const allGroups = Storage.getData(STORAGE_KEYS.GROUPS, []);
    const group = allGroups.find(g => g.id === groupId);
    if (!group || !group.members?.some(m => m.id === user.id)) {
      return { success: false, message: 'You are not a member of this group.' };
    }
    group.members = group.members.filter(m => m.id !== user.id);
    const realMembers = group.members.filter(m => !String(m.id).startsWith('sim_'));
    let next = allGroups;
    if (realMembers.length === 0) {
      next = allGroups.filter(g => g.id !== groupId);
    } else if (group.creatorId === user.id) {
      group.creatorId = realMembers[0].id;
      realMembers[0].role = 'Team Lead / Creator';
    }
    if (!Storage.saveData(STORAGE_KEYS.GROUPS, next)) {
      return { success: false, message: 'You could not leave the group. Check available browser storage and try again.' };
    }
    return { success: true, deleted: realMembers.length === 0 };
  },

  // Delete a group for everyone. Only its creator can do this.
  remove(groupId) {
    const user = Storage.getCurrentUser();
    if (!user) return { success: false, message: 'User not logged in.' };
    const allGroups = Storage.getData(STORAGE_KEYS.GROUPS, []);
    const group = allGroups.find(g => g.id === groupId);
    if (!group) return { success: false, message: 'Group not found.' };
    if (group.creatorId !== user.id) return { success: false, message: 'Only the group creator can delete this group.' };
    if (!Storage.saveData(STORAGE_KEYS.GROUPS, allGroups.filter(g => g.id !== groupId))) {
      return { success: false, message: 'The group could not be deleted. Check available browser storage and try again.' };
    }
    return { success: true };
  },

  // S12: Join study group with code
  join(code) {
    const user = Storage.getCurrentUser();
    if (!user) return { success: false, message: 'User not logged in.' };

    code = (code || '').trim().toUpperCase();
    if (!code) {
      return { success: false, message: 'Please enter an invitation code.' };
    }

    const allGroups = Storage.getData(STORAGE_KEYS.GROUPS, []);
    const group = allGroups.find(g => g.code === code);

    if (!group) {
      return { success: false, message: 'Invalid invitation code. No matching group found.' };
    }

    // Prevent duplicate membership
    const isMember = group.members.some(m => m.id === user.id);
    if (isMember) {
      return { success: false, message: 'You are already a member of this study group.' };
    }

    group.members.push({
      id: user.id,
      name: user.name,
      role: 'Member',
      weeklyMinutes: 0
    });

    if (!Storage.saveData(STORAGE_KEYS.GROUPS, allGroups)) {
      return { success: false, message: 'You could not be added to the group. Check available browser storage and try again.' };
    }

    // Evaluate badge
    if (window.Badges) Badges.evaluate(user.id);

    return { success: true, group: group };
  },

  // S13: Calculate group weekly total and member contributions
  getWeeklyStats(groupId) {
    const group = this.getGroupById(groupId);
    if (!group) return null;

    const weekDates = Utils.getCurrentWeekDates();
    const sessions = Storage.getData(STORAGE_KEYS.SESSIONS, []);

    // Derive each locally available member's contribution from real focus sessions.
    const updatedMembers = (group.members || []).filter(member => !String(member.id).startsWith('sim_')).map(member => {
      const weeklyMinutes = sessions.filter(session => session.userId === member.id && weekDates.includes(session.dateStr) && session.status === 'completed').reduce((sum, session) => sum + (session.durationMinutes || 0), 0);
      return { ...member, weeklyMinutes };
    });

    const totalMinutes = updatedMembers.reduce((sum, m) => sum + (m.weeklyMinutes || 0), 0);

    return {
      groupName: group.name,
      code: group.code,
      targetMinutes: group.weeklyChallengeTarget || 1200,
      totalMinutes: totalMinutes,
      members: updatedMembers.sort((a, b) => (b.weeklyMinutes || 0) - (a.weeklyMinutes || 0))
    };
  }
};

// Expose on window: other scripts check window.Groups, and a top-level const is never a window property.
window.Groups = Groups;
