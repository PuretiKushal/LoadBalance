import "server-only";

import { randomBytes, randomUUID } from "node:crypto";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { transferDemoAssignments } from "@/lib/demo/policy";

type DemoRole = "hod" | "faculty" | "coordinator";

function unwrap(result: any, label: string): any {
  if (result.error || result.data == null) throw new Error(`${label}: ${result.error?.message ?? "No data returned"}`);
  return result.data;
}

export async function seedDemoWorkspace(ownerId: string, ownerEmail: string, existingOwner = false) {
  const admin = createServiceRoleClient() as any;
  let departmentId: string | null = null;
  const createdFacultyIds: string[] = [];
  try {
  const suffix = randomUUID().slice(0, 8);
  const department = unwrap(
    await admin.from("departments").insert({
      name: "Demo Department",
      access_code: `DEMO-${randomUUID().slice(0, 8).toUpperCase()}`,
      is_demo: true,
      hod_id: null,
    }).select("id").single(),
    "Create demo department"
  );

  departmentId = department.id as string;
  const ownerProfile = {
    id: ownerId,
    email: ownerEmail,
    full_name: "Demo HOD",
    role: "hod",
    designation: "assistant_professor",
    department_id: departmentId,
    is_coordinator: false,
    coordinator_section_id: null,
  };

  if (existingOwner) {
    unwrap(
      await admin.from("profiles").update(ownerProfile).eq("id", ownerId).select("id").single(),
      "Restore demo profile"
    );
  } else {
    unwrap(
      await admin.from("profiles").insert(ownerProfile).select("id").single(),
      "Create demo profile"
    );
  }

  const facultySpecs = [
    { name: "Dr. Ananya Rao", designation: "assistant_professor" },
    { name: "Prof. Kiran Kumar", designation: "associate_professor" },
    { name: "Dr. Meera Das", designation: "professor" },
  ];
  const facultyIds: string[] = [ownerId];

  for (const person of facultySpecs) {
    const email = `demo-${randomUUID()}@example.com`;
    const password = randomBytes(32).toString("base64url");
    const created = unwrap(
      await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: person.name, demo_account: true },
        app_metadata: { demo_mode: true },
      }),
      "Create demo faculty account"
    );
    if (!created.user) throw new Error("Create demo faculty account: no user returned");
    facultyIds.push(created.user.id);
    createdFacultyIds.push(created.user.id);
    unwrap(
      await admin.from("profiles").insert({
        id: created.user.id,
        email,
        full_name: person.name,
        role: "faculty",
        designation: person.designation,
        department_id: departmentId,
      }).select("id").single(),
      "Create demo faculty profile"
    );
  }

  const sections = unwrap(
    await admin.from("sections").insert([
      { name: "III CSE-AI A", department_id: departmentId, branch: "CSE-AI", year: 3, semester: 5, academic_year: "2026-27", coordinator_id: ownerId },
      { name: "III CSE-AI B", department_id: departmentId, branch: "CSE-AI", year: 3, semester: 5, academic_year: "2026-27", coordinator_id: facultyIds[2] },
    ]).select("id, name"),
    "Create demo sections"
  );

  unwrap(
    await admin.from("profiles").update({ is_coordinator: true, coordinator_section_id: sections[0].id }).eq("id", ownerId).select("id").single(),
    "Assign demo coordinator"
  );
  unwrap(
    await admin.from("profiles").update({ is_coordinator: true, coordinator_section_id: sections[1].id }).eq("id", facultyIds[2]).select("id").single(),
    "Assign second demo coordinator"
  );
  unwrap(
    await admin.from("departments").update({ hod_id: ownerId }).eq("id", departmentId).select("id").single(),
    "Assign demo HOD"
  );

  const courses = unwrap(
    await admin.from("courses").insert([
      { code: "CS301", name: "Design and Analysis of Algorithms", type: "theory", required_hours: 3, department_id: departmentId },
      { code: "CS302", name: "Database Management Systems", type: "theory", required_hours: 3, department_id: departmentId },
      { code: "CS303", name: "Operating Systems", type: "theory", required_hours: 3, department_id: departmentId },
      { code: "CS304", name: "Computer Networks", type: "theory", required_hours: 3, department_id: departmentId },
      { code: "CS305", name: "Machine Learning Lab", type: "lab", required_hours: 2, department_id: departmentId },
      { code: "CS306", name: "Full Stack Development", type: "lab", required_hours: 2, department_id: departmentId },
    ]).select("id, code"),
    "Create demo courses"
  );

  const slotRows: Array<{ department_id: string; day_of_week: number; start_time: string; end_time: string; slot_type: string }> = [];
  const periods = [
    ["09:00", "09:50", "regular"],
    ["09:50", "10:40", "regular"],
    ["10:50", "11:40", "regular"],
    ["11:40", "12:30", "regular"],
    ["12:30", "13:30", "break"],
    ["13:30", "14:20", "regular"],
    ["14:20", "15:10", "regular"],
  ];
  for (let day = 1; day <= 5; day++) {
    for (const [start_time, end_time, slot_type] of periods) {
      slotRows.push({ department_id: departmentId, day_of_week: day, start_time, end_time, slot_type });
    }
  }
  const slots = unwrap(
    await admin.from("time_slots").insert(slotRows).select("id, day_of_week, start_time, slot_type"),
    "Create demo time slots"
  );
  const rooms = unwrap(
    await admin.from("rooms").insert([
      { name: "A-201", type: "classroom", capacity: 60, department_id: departmentId },
      { name: "A-202", type: "classroom", capacity: 60, department_id: departmentId },
      { name: "AI Lab 1", type: "lab", capacity: 30, department_id: departmentId },
    ]).select("id, name"),
    "Create demo rooms"
  );

  const qualifications = [];
  for (let f = 0; f < facultyIds.length; f++) {
    for (let c = 0; c < courses.length; c++) {
      for (const section of sections) {
        qualifications.push({
          faculty_id: facultyIds[f],
          course_id: courses[c].id,
          section_id: section.id,
          is_qualified: true,
          is_active_assignment: false,
        });
      }
    }
  }
  unwrap(await admin.from("faculty_courses").insert(qualifications).select("id"), "Create demo qualifications");

  const baseVersion = unwrap(
    await admin.from("plan_versions").insert({
      department_id: departmentId,
      version_number: 1,
      status: "published",
      approved_by: ownerId,
      effective_from: new Date().toISOString().slice(0, 10),
    }).select("id").single(),
    "Create published demo plan"
  );

  const periodSlots = slots.filter((slot: { slot_type: string }) => slot.slot_type !== "break");
  const timetableRows: Array<Record<string, string>> = [];
  for (let s = 0; s < sections.length; s++) {
    for (let day = 1; day <= 5; day++) {
      const daySlots = periodSlots.filter((slot: { day_of_week: number }) => slot.day_of_week === day);
      const selectedSlots = daySlots.filter((_: unknown, index: number) => [0, 1, 2, 4].includes(index));
      for (let p = 0; p < selectedSlots.length; p++) {
        const facultyIndex = (day * 2 + p + s * 2) % facultyIds.length;
        const course = courses[(day + p + s) % courses.length];
        timetableRows.push({
          plan_version_id: baseVersion.id,
          section_id: sections[s].id,
          course_id: course.id,
          faculty_id: facultyIds[facultyIndex],
          time_slot_id: selectedSlots[p].id,
          room_id: rooms[(s + p) % rooms.length].id,
        });
      }
    }
  }
  const baseEntries = unwrap(
    await admin.from("timetable_entries").insert(timetableRows).select("section_id, course_id, faculty_id, time_slot_id, room_id"),
    "Create demo timetable"
  );

  const baseWorkloadBreakdown = [
    [{ type: "teaching", hours: 10 }, { type: "coordination", hours: 3 }, { type: "mentoring", hours: 3 }],
    [{ type: "teaching", hours: 10 }, { type: "lab", hours: 4 }, { type: "mentoring", hours: 8 }],
    [{ type: "teaching", hours: 10 }, { type: "mentoring", hours: 4 }],
    [{ type: "teaching", hours: 10 }],
  ];
  const workloadRows = facultyIds.flatMap((facultyId, index) =>
    baseWorkloadBreakdown[index].map((item) => ({
      faculty_id: facultyId,
      plan_version_id: baseVersion.id,
      responsibility_type: item.type,
      weekly_hours: item.hours,
    }))
  );
  unwrap(await admin.from("workload_entries").insert(workloadRows).select("id"), "Create demo workload");

  const proposedVersion = unwrap(
    await admin.from("plan_versions").insert({
      department_id: departmentId,
      version_number: 2,
      status: "proposed",
      based_on_version_id: baseVersion.id,
      effective_from: new Date().toISOString().slice(0, 10),
    }).select("id").single(),
    "Create demo proposal"
  );

  // Move two teaching periods from the overloaded assistant professor to
  // the associate professor. This takes their combined teaching + service
  // workload from 22/14 hours to 20/16, bringing both to their caps.
  const transferredEntries = transferDemoAssignments(baseEntries, facultyIds[1], facultyIds[2], 2);
  const proposedEntries = transferredEntries.map((entry: Record<string, string>) => ({
    ...entry,
    plan_version_id: proposedVersion.id,
  }));
  unwrap(await admin.from("timetable_entries").insert(proposedEntries).select("id"), "Create proposed timetable");
  const proposedWorkloadBreakdown = [
    [{ type: "teaching", hours: 10 }, { type: "coordination", hours: 3 }, { type: "mentoring", hours: 3 }],
    [{ type: "teaching", hours: 8 }, { type: "lab", hours: 4 }, { type: "mentoring", hours: 8 }],
    [{ type: "teaching", hours: 12 }, { type: "mentoring", hours: 4 }],
    [{ type: "teaching", hours: 10 }],
  ];
  unwrap(
    await admin.from("workload_entries").insert(facultyIds.flatMap((facultyId, index) =>
      proposedWorkloadBreakdown[index].map((item) => ({
        faculty_id: facultyId,
        plan_version_id: proposedVersion.id,
        responsibility_type: item.type,
        weekly_hours: item.hours,
      }))
    )).select("id"),
    "Create proposed workload"
  );
  const simulation = unwrap(
    await admin.from("simulations").insert({
      base_version_id: baseVersion.id,
      proposed_version_id: proposedVersion.id,
      status: "valid",
      conflicts: [],
      extra_hours_summary: {},
    }).select("id").single(),
    "Create demo simulation"
  );

  const leaveStart = new Date();
  leaveStart.setDate(leaveStart.getDate() + 3);
  const leaveEnd = new Date(leaveStart);
  leaveEnd.setDate(leaveEnd.getDate() + 1);
  const request = unwrap(
    await admin.from("requests").insert({
      requester_id: facultyIds[1],
      type: "leave",
      subject: "Personal leave — family commitment",
      body: "I would like to request two days of leave due to a family commitment. Please review the attached dates and advise on coverage.",
      status: "pending",
    }).select("id").single(),
    "Create demo leave request"
  );
  unwrap(
    await admin.from("leave_requests").insert({
      request_id: request.id,
      start_date: leaveStart.toISOString().slice(0, 10),
      end_date: leaveEnd.toISOString().slice(0, 10),
      mandatory: false,
      reason: "Family commitment",
    }).select("request_id"),
    "Create demo leave details"
  );

  unwrap(
    await admin.from("notifications").insert([
      { user_id: ownerId, event_type: "REQUEST_SUBMITTED", channel: "in_app", status: "sent", payload: { title: "New leave request", message: "Dr. Ananya Rao submitted a leave request.", href: "/leave" } },
      { user_id: ownerId, event_type: "TIMETABLE_CHANGED", channel: "in_app", status: "sent", payload: { title: "Timetable proposal ready", message: "A sample rebalancing proposal is ready for review.", href: "/schedule#simulation" } },
      { user_id: facultyIds[1], event_type: "REQUEST_SUBMITTED", channel: "in_app", status: "sent", payload: { title: "Request submitted", message: "Your sample leave request is awaiting HOD review.", href: "/my-leave" } },
    ]).select("id"),
    "Create demo notifications"
  );

  return { departmentId, simulationId: simulation.id, role: "hod" as DemoRole };
  } catch (error) {
    let cleanupFailure: string | null = null;
    if (departmentId) {
      try {
        const { error: cleanupError } = await admin.rpc("cleanup_demo_workspace_seed", {
          p_department_id: departmentId,
          p_owner_id: ownerId,
        });
        if (cleanupError) cleanupFailure = cleanupError.message;
      } catch (cleanupError) {
        cleanupFailure = cleanupError instanceof Error ? cleanupError.message : String(cleanupError);
      }
    }
    for (const facultyId of createdFacultyIds) {
      try {
        const { error: deleteError } = await admin.auth.admin.deleteUser(facultyId);
        if (deleteError) {
          cleanupFailure = [cleanupFailure, `Auth user ${facultyId}: ${deleteError.message}`].filter(Boolean).join("; ");
        }
      } catch (deleteError) {
        const message = deleteError instanceof Error ? deleteError.message : String(deleteError);
        cleanupFailure = [cleanupFailure, `Auth user ${facultyId}: ${message}`].filter(Boolean).join("; ");
      }
    }
    if (cleanupFailure) {
      console.error("Demo setup failed; cleanup was incomplete:", cleanupFailure);
      throw new Error(`Demo setup failed and automatic cleanup was incomplete: ${cleanupFailure}`, { cause: error });
    }
    throw error;
  }
}
