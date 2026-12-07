/**
 * FocusPulse - Courses Module (Enhanced)
 * Implements Feature 1: Complete Course Management & S02.
 * Course CRUD, Icons, Descriptions, Archiving/Restoring, Search, Filters, and Focus Stats.
 */

const Courses = {
  // Available course icons for selection
  ICONS: ['📚', '💻', '🧪', '📐', '🔬', '⚡', '🎨', '🌐', '🧠', '📊', '📝', '🎯'],

  // Get courses for current user
  getAll(includeArchived = true) {
    const user = Storage.getCurrentUser();
    if (!user) return [];
    const courses = Storage.getData(STORAGE_KEYS.COURSES, []);
    const userCourses = courses.filter(c => c.userId === user.id);
    return includeArchived ? userCourses : userCourses.filter(c => !c.isArchived);
  },

  getById(id) {
    const user = Storage.getCurrentUser();
    const courses = Storage.getData(STORAGE_KEYS.COURSES, []);
    return courses.find(c => c.id === id && c.userId === user?.id);
  },

  // Add course with duplicate validation, custom icon, color, description, and weekly target
  add(name, code, description = '', color = '#244333', icon = '📚', targetMinutes = 300) {
    const user = Storage.getCurrentUser();
    if (!user) return { success: false, message: 'User not logged in.' };

    name = (name || '').trim();
    code = (code || '').trim().toUpperCase();
    description = (description || '').trim();
    color = color || '#244333';
    icon = icon || '📚';
    targetMinutes = parseInt(targetMinutes, 10) || 300;

    if (!name) {
      return { success: false, message: 'Course name cannot be blank.' };
    }

    const allCourses = Storage.getData(STORAGE_KEYS.COURSES, []);
    const userCourses = allCourses.filter(c => c.userId === user.id);

    // Prevent duplicate course names or codes for the same user
    const duplicate = userCourses.find(c => 
      c.name.toLowerCase() === name.toLowerCase() || (code && (c.code || '').toLowerCase() === code.toLowerCase())
    );
    if (duplicate) {
      return { success: false, message: 'A course with this title or code already exists in your account.' };
    }

    const newCourse = {
      id: 'crs_' + Date.now(),
      userId: user.id,
      name: name,
      code: code, // empty when the student gives no code
      description: description,
      color: color,
      icon: icon,
      targetMinutes: targetMinutes,
      isArchived: false,
      createdAt: Utils.getLocalDateString()
    };

    allCourses.push(newCourse);
    if (!Storage.saveData(STORAGE_KEYS.COURSES, allCourses)) {
      return { success: false, message: 'Course could not be saved. Check available browser storage and try again.' };
    }

    return { success: true, course: newCourse };
  },

  // Update existing course details
  update(id, data) {
    const allCourses = Storage.getData(STORAGE_KEYS.COURSES, []);
    const user = Storage.getCurrentUser();
    const courseIndex = allCourses.findIndex(c => c.id === id && c.userId === user?.id);
    if (courseIndex === -1) {
      return { success: false, message: 'Course not found.' };
    }
    const oldName = allCourses[courseIndex].name;

    // Check duplicate if name or code changed (an empty code never clashes)
    const newCode = typeof data.code === 'string' ? data.code.trim().toUpperCase() : null;
    if (data.name || newCode) {
      const duplicate = allCourses.find(c => 
        c.userId === user.id && 
        c.id !== id && 
        (
          (data.name && c.name.toLowerCase() === data.name.trim().toLowerCase()) ||
          (newCode && (c.code || '').toUpperCase() === newCode)
        )
      );
      if (duplicate) {
        return { success: false, message: 'Another course already has this title or code.' };
      }
    }

    allCourses[courseIndex] = {
      ...allCourses[courseIndex],
      ...data,
      name: data.name ? data.name.trim() : allCourses[courseIndex].name,
      code: newCode !== null ? newCode : allCourses[courseIndex].code,
      targetMinutes: data.targetMinutes ? parseInt(data.targetMinutes, 10) : allCourses[courseIndex].targetMinutes
    };

    if (!Storage.saveData(STORAGE_KEYS.COURSES, allCourses)) {
      return { success: false, message: 'Course changes could not be saved. Check available browser storage and try again.' };
    }
    if (oldName !== allCourses[courseIndex].name) this.renameReferences(id, oldName, allCourses[courseIndex].name);
    return { success: true, course: allCourses[courseIndex] };
  },

  // Tasks and notes link to a course by its name, and sessions, planner entries and exams keep a copy
  // of it. After a rename, point them all at the new name so nothing is left behind.
  renameReferences(id, oldName, newName) {
    [STORAGE_KEYS.TASKS, STORAGE_KEYS.NOTES, STORAGE_KEYS.PLANNER_EVENTS, STORAGE_KEYS.EXAMS, STORAGE_KEYS.SESSIONS].forEach(key => {
      let changed = false;
      const items = Storage.getUserItems(key).map(item => {
        const linked = item.courseId === id || (!item.courseId && (item.course === oldName || item.courseName === oldName));
        if (!linked) return item;
        const next = { ...item };
        if (item.course === oldName) next.course = newName;
        if (item.courseName === oldName) next.courseName = newName;
        if (next.course !== item.course || next.courseName !== item.courseName) changed = true;
        return next;
      });
      if (changed) Storage.saveUserItems(key, items);
    });
  },

  // Archive course
  archive(id) {
    return this.update(id, { isArchived: true });
  },

  // Restore archived course
  restore(id) {
    return this.update(id, { isArchived: false });
  },

  // Delete course
  delete(id) {
    const user = Storage.getCurrentUser();
    if (!user) return { success: false, message: 'User not logged in.' };
    let allCourses = Storage.getData(STORAGE_KEYS.COURSES, []);
    if (!allCourses.some(course => course.id === id && course.userId === user.id)) {
      return { success: false, message: 'Course not found.' };
    }
    allCourses = allCourses.filter(c => c.id !== id || c.userId !== user?.id);
    if (!Storage.saveData(STORAGE_KEYS.COURSES, allCourses)) {
      return { success: false, message: 'Course could not be deleted. Check available browser storage and try again.' };
    }
    return { success: true };
  },

  // Search & Filter courses
  search(query = '', status = 'all') {
    let list = this.getAll(true);
    query = (query || '').toLowerCase().trim();

    if (status === 'active') {
      list = list.filter(c => !c.isArchived);
    } else if (status === 'archived') {
      list = list.filter(c => c.isArchived);
    }

    if (query) {
      list = list.filter(c => 
        c.name.toLowerCase().includes(query) || 
        (c.code || '').toLowerCase().includes(query) || 
        (c.description && c.description.toLowerCase().includes(query))
      );
    }

    return list;
  },

  // Comprehensive stats for a course
  getStats(courseId) {
    const course = this.getById(courseId);
    if (!course) return null;

    const user = Storage.getCurrentUser();
    const sessions = Storage.getData(STORAGE_KEYS.SESSIONS, [])
      .filter(s => s.userId === user?.id && s.courseId === courseId && s.status === 'completed');

    const totalMinutes = sessions.reduce((sum, s) => sum + (s.durationMinutes || 0), 0);
    const completedSessions = sessions.length;

    // Weekly focus minutes
    const weekDates = Utils.getCurrentWeekDates();
    const weeklyMinutes = sessions
      .filter(s => weekDates.includes(s.dateStr))
      .reduce((sum, s) => sum + (s.durationMinutes || 0), 0);

    const targetMinutes = course.targetMinutes || 300;
    const progressPercent = Math.min(100, Math.round((weeklyMinutes / targetMinutes) * 100));

    return {
      totalMinutes,
      completedSessions,
      weeklyMinutes,
      targetMinutes,
      progressPercent
    };
  },

  // Calculate total focus minutes completed for this course
  getFocusMinutes(courseId) {
    const stats = this.getStats(courseId);
    return stats ? stats.totalMinutes : 0;
  }
};

// Courses saved without a code used to get the placeholder "COURSE", which made every such course
// clash with the others on edit. Clear those placeholders once so they count as "no code".
(function clearPlaceholderCodes() {
  const all = Storage.getData(STORAGE_KEYS.COURSES, []);
  if (!Array.isArray(all) || !all.some(c => c?.code === 'COURSE')) return;
  Storage.saveData(STORAGE_KEYS.COURSES, all.map(c => (c?.code === 'COURSE' ? { ...c, code: '' } : c)));
})();

// Expose on window: other scripts check window.Courses, and a top-level const is never a window property.
window.Courses = Courses;
