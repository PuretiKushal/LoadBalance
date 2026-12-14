"use client";

import { useMemo, useRef, useState } from "react";
import { BackgroundEffects, ThemeToggle } from "@/components/BackgroundEffects";

type Role = "hod" | "faculty" | "coordinator";
type Page = "dashboard" | "schedule" | "imports" | "optimizer" | "requests" | "copilot" | "settings";
type Faculty = { id: number; name: string; designation: string; hours: number; limit: number; skills: string[] };
type Course = { code: string; name: string; type: string; hours: number; sessions: number };
type Section = { name: string; branch: string; semester: number; students: number };

const initialFaculty: Faculty[] = [
  { id: 1, name: "Dr. Ananya Rao", designation: "Assistant Professor", hours: 18, limit: 16, skills: ["CS501", "CS503", "CS505"] },
  { id: 2, name: "Prof. Kiran Kumar", designation: "Associate Professor", hours: 16, limit: 16, skills: ["CS502", "CS504"] },
  { id: 3, name: "Dr. Meera Das", designation: "Professor", hours: 12, limit: 16, skills: ["CS503", "CS506"] },
  { id: 4, name: "Mr. Arjun Nair", designation: "Assistant Professor", hours: 14, limit: 16, skills: ["CS505", "CS507"] },
];
const initialCourses: Course[] = [
  { code: "CS501", name: "Design & Analysis of Algorithms", type: "Theory", hours: 1, sessions: 4 },
  { code: "CS502", name: "Database Management Systems", type: "Theory", hours: 1, sessions: 4 },
  { code: "CS503", name: "Operating Systems", type: "Theory", hours: 1, sessions: 4 },
  { code: "CS504", name: "Computer Networks", type: "Theory", hours: 1, sessions: 3 },
  { code: "CS505", name: "Full Stack Development Lab", type: "Lab", hours: 2, sessions: 2 },
  { code: "CS506", name: "Machine Learning", type: "Theory", hours: 1, sessions: 3 },
];
const initialSections: Section[] = [{ name: "III CSE-AI A", branch: "CSE-AI", semester: 5, students: 62 }, { name: "III CSE-AI B", branch: "CSE-AI", semester: 5, students: 58 }];
const initialRequests = [
  { id: 1, name: "Dr. Meera Das", type: "Leave", date: "18 Dec 2026", detail: "Personal appointment; coverage plan attached.", status: "Pending" },
  { id: 2, name: "Prof. Kiran Kumar", type: "Duty swap", date: "21 Dec 2026", detail: "Swap Monday period 2 with Wednesday period 3.", status: "Pending" },
  { id: 3, name: "Dr. Ananya Rao", type: "Workload review", date: "16 Dec 2026", detail: "Request to review lab contact hours.", status: "Approved" },
];
const nav: Record<Role, { page: Page; label: string; icon: string }[]> = {
  hod: [
    { page: "dashboard", label: "Dashboard", icon: "▦" }, { page: "schedule", label: "Schedule", icon: "▤" },
    { page: "imports", label: "Imports", icon: "⇧" }, { page: "optimizer", label: "Optimizer", icon: "✳" },
    { page: "requests", label: "Requests", icon: "✎" }, { page: "settings", label: "Settings", icon: "⚙" },
  ],
  faculty: [
    { page: "dashboard", label: "My Schedule", icon: "▤" }, { page: "requests", label: "My Requests", icon: "✎" },
    { page: "copilot", label: "AI Copilot", icon: "✧" }, { page: "settings", label: "Settings", icon: "⚙" },
  ],
  coordinator: [
    { page: "dashboard", label: "Section Overview", icon: "▦" }, { page: "schedule", label: "Section Timetable", icon: "▤" },
    { page: "requests", label: "Notices", icon: "✎" }, { page: "settings", label: "Settings", icon: "⚙" },
  ],
};
const initialTimetable = [
  ["Monday", "09:00–09:50", "Design & Analysis of Algorithms", "A-201", "Dr. Ananya Rao"],
  ["Monday", "09:50–10:40", "Database Management Systems", "A-201", "Prof. Kiran Kumar"],
  ["Monday", "10:50–11:40", "Operating Systems", "A-202", "Dr. Meera Das"],
  ["Tuesday", "09:00–09:50", "Computer Networks", "A-202", "Prof. Kiran Kumar"],
  ["Tuesday", "11:40–13:20", "Full Stack Development Lab", "AI Lab 1", "Mr. Arjun Nair"],
  ["Wednesday", "09:50–10:40", "Design & Analysis of Algorithms", "A-201", "Dr. Ananya Rao"],
  ["Wednesday", "13:30–14:20", "Machine Learning", "A-202", "Dr. Meera Das"],
  ["Thursday", "10:50–11:40", "Database Management Systems", "A-202", "Prof. Kiran Kumar"],
  ["Friday", "09:00–09:50", "Operating Systems", "A-201", "Dr. Meera Das"],
  ["Friday", "13:30–15:10", "Project Lab", "AI Lab 1", "Dr. Ananya Rao"],
];

function Panel({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return <section className="card panel" style={{ marginBottom: "1.2rem" }}><div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem", flexWrap: "wrap" }}><h3>{title}</h3>{action}</div>{children}</section>;
}
function timeRange(value: string): [number, number] | null {
  const match = value.match(/(\d{1,2}):(\d{2})\s*[–-]\s*(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const start = Number(match[1]) * 60 + Number(match[2]);
  const end = Number(match[3]) * 60 + Number(match[4]);
  return end > start ? [start, end] : null;
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="field"><label>{label}</label>{children}</div>;
}

export function DemoExperience() {
  const [role, setRole] = useState<Role>("hod");
  const [page, setPage] = useState<Page>("dashboard");
  const [faculty, setFaculty] = useState(initialFaculty);
  const [schedule, setSchedule] = useState(initialTimetable);
  const [courses, setCourses] = useState(initialCourses);
  const [sections, setSections] = useState(initialSections);
  const [requests, setRequests] = useState(initialRequests);
  const [approved, setApproved] = useState(false);
  const [previewed, setPreviewed] = useState(false);
  const [notice, setNotice] = useState("");
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [courseForm, setCourseForm] = useState({ code: "", name: "", type: "Theory", hours: "1", sessions: "3" });
  const [sectionForm, setSectionForm] = useState({ name: "", branch: "CSE-AI", semester: "5", students: "60" });
  const [requestForm, setRequestForm] = useState({ type: "Leave", date: "", detail: "" });
  const [copilotType, setCopilotType] = useState("Lesson plan");
  const [copilotTopic, setCopilotTopic] = useState("Design & Analysis of Algorithms");
  const [copilotOutput, setCopilotOutput] = useState("");
  const [activeImport, setActiveImport] = useState("courses");
  const [slotDays, setSlotDays] = useState(6);
  const [periodsPerDay, setPeriodsPerDay] = useState(5);
  const [coordinatorId, setCoordinatorId] = useState(3);
  const [profileName, setProfileName] = useState("Demo HOD");

  const pending = requests.filter((r) => r.status === "Pending").length;
  const over = faculty.filter((f) => (approved && f.id === 1 ? 16 : f.hours) > f.limit).length;
  const title = nav[role].find((item) => item.page === page)?.label ?? "Dashboard";
  const roleName = role === "hod" ? "HOD" : role === "faculty" ? "Faculty" : "Coordinator";
  const myFaculty = faculty[0];
  const workload = useMemo(() => faculty.map((f) => ({ ...f, shownHours: approved && f.id === 1 ? 16 : approved && f.id === 3 ? 14 : f.hours })), [faculty, approved]);
  const scheduleConflicts = useMemo(() => {
    const found: { first: number; second: number; day: string; resource: string }[] = [];
    for (let i = 0; i < schedule.length; i++) {
      const a = timeRange(schedule[i][1]);
      if (!a) continue;
      for (let j = i + 1; j < schedule.length; j++) {
        const b = timeRange(schedule[j][1]);
        if (!b || schedule[i][0] !== schedule[j][0] || a[0] >= b[1] || b[0] >= a[1]) continue;
        if (schedule[i][4] === schedule[j][4]) found.push({ first: i + 1, second: j + 1, day: schedule[i][0], resource: schedule[i][4] + " (faculty)" });
        if (schedule[i][3].trim() && schedule[i][3].trim().toLowerCase() === schedule[j][3].trim().toLowerCase()) found.push({ first: i + 1, second: j + 1, day: schedule[i][0], resource: schedule[i][3] + " (room)" });
      }
    }
    return found;
  }, [schedule]);

  function toast(message: string) {
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    setNotice(message);
    noticeTimer.current = window.setTimeout(() => setNotice(""), 2800);
  }
  function changeRole(next: Role) { setRole(next); setPage("dashboard"); setProfileName(next==="hod"?"Demo HOD":next==="faculty"?"Dr. Ananya Rao":"Dr. Meera Das"); }
  function reset() {
    setRole("hod"); setPage("dashboard");
    setFaculty(initialFaculty); setCourses(initialCourses); setSections(initialSections); setRequests(initialRequests); setSchedule(initialTimetable);
    setApproved(false); setPreviewed(false); setCopilotOutput(""); setCopilotType("Lesson plan"); setCopilotTopic("Design & Analysis of Algorithms");
    setSlotDays(6); setPeriodsPerDay(5); setCoordinatorId(3); setProfileName("Demo HOD");
    setCourseForm({ code: "", name: "", type: "Theory", hours: "1", sessions: "3" });
    setSectionForm({ name: "", branch: "CSE-AI", semester: "5", students: "60" });
    setRequestForm({ type: "Leave", date: "", detail: "" }); setActiveImport("courses");
    toast("All demo data, forms and role settings restored.");
  }
  function addCourse(event: React.FormEvent) {
    event.preventDefault();
    if (!courseForm.code.trim() || !courseForm.name.trim()) return;
    if (courses.some((c) => c.code.toLowerCase() === courseForm.code.toLowerCase())) { toast("A course with that code already exists."); return; }
    setCourses((items) => [...items, { ...courseForm, code: courseForm.code.toUpperCase(), hours: Number(courseForm.hours), sessions: Number(courseForm.sessions) }]);
    setCourseForm({ code: "", name: "", type: "Theory", hours: "1", sessions: "3" }); toast("Course added to local demo data.");
  }
  function addSection(event: React.FormEvent) {
    event.preventDefault();
    if (!sectionForm.name.trim()) return;
    setSections((items) => [...items, { ...sectionForm, semester: Number(sectionForm.semester), students: Number(sectionForm.students) }]);
    setSectionForm({ name: "", branch: "CSE-AI", semester: "5", students: "60" }); toast("Section added to local demo data.");
  }
  function submitRequest(event: React.FormEvent) {
    event.preventDefault();
    setRequests((items) => [{ id: Math.max(0, ...items.map((r) => r.id)) + 1, name: "Dr. Ananya Rao", ...requestForm, status: "Pending" }, ...items]);
    setRequestForm({ type: "Leave", date: "", detail: "" }); toast("Sample request submitted locally.");
  }
  function importSample() {
    if (activeImport === "courses") setCourses(initialCourses);
    if (activeImport === "sections") setSections(initialSections);
    if (activeImport === "qualifications") setFaculty(initialFaculty);
    toast("Sample " + activeImport + " dataset loaded. Existing demo data replaced.");
  }

  return <>
    <BackgroundEffects />
    <nav className="topnav">
      <a className="logo" href="/" style={{ textDecoration: "none" }}>Load<span>Balance</span></a>
      <div className="nav-right">
        <span className="demo-badge">DEMO · LOCAL SAMPLE DATA</span>
        <ThemeToggle />
        <label htmlFor="demo-role" style={{ fontSize: ".7rem", color: "var(--paper-dim)" }}>VIEW AS</label>
        <select id="demo-role" value={role} onChange={(e) => changeRole(e.target.value as Role)} style={{ background: "var(--ink-2)", color: "var(--paper)", border: "1px solid var(--line)", padding: ".5rem", borderRadius: "3px" }}>
          <option value="hod">HOD</option><option value="faculty">Faculty</option><option value="coordinator">Coordinator</option>
        </select>
      </div>
    </nav>
    <div id="appShell">
      <aside className="sidebar">
        <div style={{ fontFamily: "var(--font-mono)", fontSize: ".62rem", color: "var(--paper-dim)", letterSpacing: ".1em", textTransform: "uppercase", padding: ".2rem .7rem .8rem" }}>Demo workspace</div>
        {nav[role].map((item) => <button key={item.page} className={"side-link " + (page === item.page ? "active" : "")} onClick={() => setPage(item.page)}><span className="ic">{item.icon}</span>{item.label}{item.page === "requests" && pending > 0 && role === "hod" && <span className="side-badge">{pending}</span>}</button>)}
        <div className="sidebar-bottom">
          <div className="sidebar-user"><div className="avatar">{role === "hod" ? "AR" : role === "faculty" ? "AR" : "MD"}</div><div className="who"><b>{profileName}</b><span>{roleName} · CSE-AI</span></div></div>
          <p style={{ fontSize: ".65rem", color: "var(--paper-dim)", padding: ".3rem .6rem", lineHeight: 1.5 }}>No account needed. Changes stay in this browser session.</p>
          <button className="sidebar-signout" onClick={reset}>↻ Reset demo</button>
        </div>
      </aside>
      <main className="main">
        <div className="topbar"><div><h1>{role === "faculty" && page === "dashboard" ? "My Schedule" : title}</h1><p>CSE-AI · Academic year 2026–27 · Demo workspace</p></div><span className="pill teal">SIMULATED DATA</span></div>

        {page === "dashboard" && role === "hod" && <>
          <div className="stat-grid">
            <div className="stat-card"><span className="lbl">Faculty Over Limit</span><span className="val flag">{over}</span><span className="sub">out of {faculty.length}</span></div>
            <div className="stat-card"><span className="lbl">At Limit</span><span className="val" style={{ color: "var(--hold)" }}>{workload.filter((f) => f.shownHours === f.limit).length}</span></div>
            <div className="stat-card"><span className="lbl">Within Limit</span><span className="val" style={{ color: "var(--teal)" }}>{workload.filter((f) => f.shownHours < f.limit).length}</span></div>
            <div className="stat-card"><span className="lbl">Pending Requests</span><span className="val">{pending}</span><button className="btn-ghost btn-sm" onClick={() => setPage("requests")}>Review →</button></div>
          </div>
          <Panel title="Department setup progress"><div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: ".7rem" }}>{[{label:"Sections",value:sections.length},{label:"Courses",value:courses.length},{label:"Time slots",value:slotDays*periodsPerDay},{label:"Faculty",value:faculty.length},{label:"Qualifications",value:faculty.reduce((n,f)=>n+f.skills.length,0)}].map((x)=><div key={x.label} style={{ border:"1px solid var(--line)",padding:".9rem",borderRadius:"4px" }}><span className="lbl">{x.label}</span><div style={{ fontFamily:"var(--font-display)",fontSize:"1.5rem",marginTop:".4rem" }}>{x.value}</div></div>)}</div><button className="btn-ghost btn-sm" style={{ marginTop:"1rem" }} onClick={()=>setPage("schedule")}>Manage department setup →</button></Panel>
          <Panel title="Faculty workload"><table><thead><tr><th>Faculty</th><th>Designation</th><th className="center">Hours</th><th className="center">Limit</th><th>Status</th></tr></thead><tbody>{workload.map((f)=><tr key={f.id}><td>{f.name}</td><td style={{color:"var(--paper-dim)"}}>{f.designation}</td><td className="center">{f.shownHours}h</td><td className="center">{f.limit}h</td><td><span className={"pill "+(f.shownHours>f.limit?"flag":f.shownHours===f.limit?"hold":"teal")}>{f.shownHours>f.limit?"Over":f.shownHours===f.limit?"At limit":"Within"}</span></td></tr>)}</tbody></table></Panel>
          <Panel title="Needs your attention"><p style={{fontSize:".85rem",marginBottom:".8rem"}}>Dr. Ananya Rao is 2 hours above the weekly cap.</p><button className="btn-primary btn-sm" onClick={()=>setPage("optimizer")}>Open optimizer →</button></Panel>
        </>}

        {page === "dashboard" && role === "faculty" && <>
          <div className="stat-grid" style={{gridTemplateColumns:"repeat(3,1fr)"}}><div className="stat-card"><span className="lbl">Weekly Hours</span><span className="val">{approved?16:myFaculty.hours}h</span></div><div className="stat-card"><span className="lbl">Workload Limit</span><span className="val">{myFaculty.limit}h</span></div><div className="stat-card"><span className="lbl">Status</span><span className="val" style={{color:"var(--teal)"}}>{approved?"Within":"Over"}</span></div></div>
          <Panel title="My weekly timetable"><table><thead><tr><th>Day</th><th>Time</th><th>Course</th><th>Room</th></tr></thead><tbody>{schedule.filter((r)=>r[4]==="Dr. Ananya Rao").map((r,i)=><tr key={i}><td>{r[0]}</td><td>{r[1]}</td><td>{r[2]}</td><td>{r[3]}</td></tr>)}</tbody></table></Panel>
          <Panel title="Workload summary"><p style={{fontSize:".85rem",color:"var(--paper-dim)"}}>Teaching, lab and project supervision allocations for the current published plan.</p><div style={{height:"9px",background:"var(--line)",borderRadius:"9px",margin:"1rem 0"}}><div style={{height:"100%",width:(approved?100:112.5)+"%",maxWidth:"100%",background:"var(--teal)",borderRadius:"9px"}}/></div><span className="pill teal">Plan version 4 · Sample</span></Panel>
        </>}

        {page === "dashboard" && role === "coordinator" && <>
          <div className="stat-grid"><div className="stat-card"><span className="lbl">Section</span><span className="val">III-A</span></div><div className="stat-card"><span className="lbl">Students</span><span className="val">62</span></div><div className="stat-card"><span className="lbl">Weekly Periods</span><span className="val">30</span></div><div className="stat-card"><span className="lbl">Notices</span><span className="val">2</span></div></div>
          <Panel title="Coordinator overview"><p style={{fontSize:".85rem",color:"var(--paper-dim)"}}>Your section timetable is published as version 4. Review the weekly plan and circulate the latest copy to students.</p><button className="btn-primary btn-sm" style={{marginTop:"1rem"}} onClick={()=>setPage("schedule")}>Open section timetable →</button></Panel>
        </>}

        {page === "schedule" && role === "hod" && <>
          <Panel title={"1. Sections ("+sections.length+")"}><form onSubmit={addSection} style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(130px,1fr))",gap:".7rem",alignItems:"end"}}><Field label="Section name"><input required value={sectionForm.name} onChange={e=>setSectionForm({...sectionForm,name:e.target.value})} placeholder="e.g. III CSE-AI C"/></Field><Field label="Branch"><input value={sectionForm.branch} onChange={e=>setSectionForm({...sectionForm,branch:e.target.value})}/></Field><Field label="Semester"><input type="number" min="1" max="8" value={sectionForm.semester} onChange={e=>setSectionForm({...sectionForm,semester:e.target.value})}/></Field><Field label="Students"><input type="number" min="1" value={sectionForm.students} onChange={e=>setSectionForm({...sectionForm,students:e.target.value})}/></Field><button className="btn-primary btn-sm" type="submit">Add section</button></form><table style={{marginTop:"1rem"}}><thead><tr><th>Name</th><th>Branch</th><th>Semester</th><th>Students</th></tr></thead><tbody>{sections.map((s,i)=><tr key={i}><td>{s.name}</td><td>{s.branch}</td><td>{s.semester}</td><td>{s.students}</td></tr>)}</tbody></table></Panel>
          <Panel title={"2. Courses ("+courses.length+")"}><form onSubmit={addCourse} style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(130px,1fr))",gap:".7rem",alignItems:"end"}}><Field label="Course code"><input required value={courseForm.code} onChange={e=>setCourseForm({...courseForm,code:e.target.value})} placeholder="CS508"/></Field><Field label="Course name"><input required value={courseForm.name} onChange={e=>setCourseForm({...courseForm,name:e.target.value})} placeholder="Course title"/></Field><Field label="Type"><select value={courseForm.type} onChange={e=>setCourseForm({...courseForm,type:e.target.value})}><option>Theory</option><option>Lab</option><option>Project</option></select></Field><Field label="Hrs/session"><input type="number" min="1" max="4" value={courseForm.hours} onChange={e=>setCourseForm({...courseForm,hours:e.target.value})}/></Field><Field label="Sessions/week"><input type="number" min="1" max="8" value={courseForm.sessions} onChange={e=>setCourseForm({...courseForm,sessions:e.target.value})}/></Field><button className="btn-primary btn-sm" type="submit">Add course</button></form><table style={{marginTop:"1rem"}}><thead><tr><th>Code</th><th>Course</th><th>Type</th><th>Hours</th><th>Sessions/wk</th></tr></thead><tbody>{courses.map(c=><tr key={c.code}><td>{c.code}</td><td>{c.name}</td><td>{c.type}</td><td>{c.hours}</td><td>{c.sessions}</td></tr>)}</tbody></table></Panel>
          <Panel title="3. Weekly time-slot grid"><p style={{fontSize:".84rem",color:"var(--paper-dim)"}}>Configure the weekly teaching grid. Changes update the sample department setup immediately.</p><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(160px,1fr))",gap:".8rem",marginTop:"1rem"}}><Field label="Teaching days"><select value={slotDays} onChange={e=>setSlotDays(Number(e.target.value))}><option value={5}>5 days · Mon–Fri</option><option value={6}>6 days · Mon–Sat</option></select></Field><Field label="Periods per day"><select value={periodsPerDay} onChange={e=>setPeriodsPerDay(Number(e.target.value))}><option value={4}>4 periods</option><option value={5}>5 periods</option><option value={6}>6 periods</option><option value={7}>7 periods</option></select></Field></div><p style={{fontSize:".8rem",marginTop:".5rem"}}><strong>{slotDays*periodsPerDay} teaching periods</strong> per week, excluding breaks.</p><button className="btn-ghost btn-sm" style={{marginTop:".8rem"}} onClick={()=>toast("Weekly slot grid updated locally.")}>Apply time-slot grid</button></Panel>
          <Panel title="4. Faculty qualifications"><p style={{fontSize:".84rem",color:"var(--paper-dim)"}}>Toggle the courses each faculty member is qualified to teach. The matrix is local to this demo.</p><div style={{overflowX:"auto",marginTop:"1rem"}}><table><thead><tr><th>Faculty</th>{courses.map(course=><th key={course.code}>{course.code}</th>)}</tr></thead><tbody>{faculty.map(f=><tr key={f.id}><td style={{whiteSpace:"nowrap"}}>{f.name}</td>{courses.map(course=><td key={course.code} className="center"><input aria-label={f.name+" qualified for "+course.code} type="checkbox" checked={f.skills.includes(course.code)} onChange={e=>setFaculty(items=>items.map(x=>x.id===f.id?{...x,skills:e.target.checked?[...x.skills,course.code]:x.skills.filter(k=>k!==course.code)}:x))}/></td>)}</tr>)}</tbody></table></div></Panel>
          <Panel title="5. Faculty workload and limits"><p style={{fontSize:".84rem",color:"var(--paper-dim)"}}>Edit teaching hours and weekly caps to see overload indicators update across the dashboard.</p><div style={{overflowX:"auto",marginTop:"1rem"}}><table><thead><tr><th>Faculty</th><th>Weekly hours</th><th>Weekly cap</th><th>Load</th></tr></thead><tbody>{faculty.map(f=><tr key={f.id}><td>{f.name}</td><td><input aria-label={f.name+" weekly hours"} type="number" min="0" max="40" value={f.hours} onChange={e=>setFaculty(items=>items.map(x=>x.id===f.id?{...x,hours:Number(e.target.value)}:x))} style={{width:"76px",background:"var(--ink)",color:"var(--paper)",border:"1px solid var(--line)",padding:".45rem"}}/></td><td><input aria-label={f.name+" weekly cap"} type="number" min="1" max="40" value={f.limit} onChange={e=>setFaculty(items=>items.map(x=>x.id===f.id?{...x,limit:Number(e.target.value)}:x))} style={{width:"76px",background:"var(--ink)",color:"var(--paper)",border:"1px solid var(--line)",padding:".45rem"}}/></td><td><span className={"pill "+(f.hours>f.limit?"flag":f.hours===f.limit?"hold":"teal")}>{f.hours>f.limit?"Over limit":f.hours===f.limit?"At limit":"Within limit"}</span></td></tr>)}</tbody></table></div></Panel>
          <Panel title="6. Timetable editor"><p style={{fontSize:".84rem",color:"var(--paper-dim)"}}>Edit course, assigned faculty, day, time and room for each sample timetable entry. The faculty schedule views update immediately.</p><div style={{margin:".8rem 0"}}><span className={"pill "+(scheduleConflicts.length?"flag":"teal")}>{scheduleConflicts.length? scheduleConflicts.length+" scheduling conflicts detected":"No scheduling conflicts detected"}</span>{scheduleConflicts.length>0&&<ul style={{fontSize:".78rem",color:"var(--paper-dim)",marginTop:".6rem",paddingLeft:"1.2rem"}}>{scheduleConflicts.map((conflict,i)=><li key={i}>Rows {conflict.first} and {conflict.second} · {conflict.day} · overlapping {conflict.resource}</li>)}</ul>}</div><div style={{overflowX:"auto",marginTop:"1rem"}}><table><thead><tr><th>Day</th><th>Time</th><th>Course</th><th>Room</th><th>Faculty</th><th>Action</th></tr></thead><tbody>{schedule.map((r,i)=><tr key={i}><td><select aria-label={"Day for slot "+(i+1)} value={r[0]} onChange={e=>setSchedule(rows=>rows.map((x,j)=>j===i?[e.target.value,...x.slice(1)]:x))}><option>Monday</option><option>Tuesday</option><option>Wednesday</option><option>Thursday</option><option>Friday</option><option>Saturday</option></select></td><td><input aria-label={"Time for slot "+(i+1)} value={r[1]} onChange={e=>setSchedule(rows=>rows.map((x,j)=>j===i?[x[0],e.target.value,...x.slice(2)]:x))} style={{minWidth:"120px"}}/></td><td><select aria-label={"Course for slot "+(i+1)} value={r[2]} onChange={e=>setSchedule(rows=>rows.map((x,j)=>j===i?[x[0],x[1],e.target.value,...x.slice(3)]:x))}>{courses.map(course=><option key={course.code}>{course.name}</option>)}</select></td><td><input aria-label={"Room for slot "+(i+1)} value={r[3]} onChange={e=>setSchedule(rows=>rows.map((x,j)=>j===i?[...x.slice(0,3),e.target.value,x[4]]:x))} style={{minWidth:"90px"}}/></td><td><select aria-label={"Faculty for slot "+(i+1)} value={r[4]} onChange={e=>setSchedule(rows=>rows.map((x,j)=>j===i?[...x.slice(0,4),e.target.value]:x))}>{faculty.map(member=><option key={member.id}>{member.name}</option>)}</select></td><td><button className="btn-ghost btn-sm" aria-label={"Remove timetable row "+(i+1)} onClick={()=>setSchedule(rows=>rows.filter((_,j)=>j!==i))}>Remove</button></td></tr>)}</tbody></table></div><div style={{display:"flex",gap:".6rem",flexWrap:"wrap",marginTop:"1rem"}}><button className="btn-primary btn-sm" onClick={()=>setSchedule(rows=>[...rows,["Monday","15:20–16:10",courses[0]?.name??"Design & Analysis of Algorithms","A-203",faculty[0]?.name??"Dr. Ananya Rao"]])}>＋ Add timetable row</button><button className="btn-ghost btn-sm" onClick={()=>{setSchedule(initialTimetable);toast("Timetable restored to sample plan.");}}>Restore sample timetable</button></div></Panel>
          <Panel title="5. Section coordinators"><p style={{fontSize:".84rem",color:"var(--paper-dim)"}}>Choose which faculty member coordinates the section.</p><div style={{maxWidth:"360px",marginTop:"1rem"}}><Field label="III CSE-AI A coordinator"><select value={coordinatorId} onChange={e=>setCoordinatorId(Number(e.target.value))}>{faculty.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></Field></div><span className="pill teal">Assigned: {faculty.find(f=>f.id===coordinatorId)?.name}</span></Panel>
        </>}

        {page === "schedule" && role !== "hod" && <Panel title={role==="faculty"?"My teaching schedule":"III CSE-AI A · Full section timetable"}><table><thead><tr><th>Day</th><th>Time</th><th>Course</th><th>Room</th><th>Faculty</th></tr></thead><tbody>{schedule.filter(r=>role!=="faculty"||r[4]==="Dr. Ananya Rao").map((r,i)=><tr key={i}>{r.map((c,j)=><td key={j}>{c}</td>)}</tr>)}</tbody></table><button className="btn-ghost btn-sm" style={{marginTop:"1rem"}} onClick={()=>toast("A printable timetable would be generated by the full application.")}>Prepare circulation copy</button></Panel>}

        {page === "imports" && <Panel title="Bulk data import"><p style={{fontSize:".84rem",color:"var(--paper-dim)",marginBottom:"1rem"}}>Load representative datasets to explore how bulk setup works. File parsing and validation are represented with sample data in this offline demo.</p><div style={{display:"flex",gap:".6rem",flexWrap:"wrap",marginBottom:"1rem"}}>{["courses","sections","qualifications"].map(k=><button key={k} className={"btn-ghost btn-sm "+(activeImport===k?"active":"")} onClick={()=>setActiveImport(k)}>{k[0].toUpperCase()+k.slice(1)}</button>)}</div><div style={{border:"1px dashed var(--line)",borderRadius:"5px",padding:"1.5rem",textAlign:"center"}}><div style={{fontSize:"1.5rem",marginBottom:".5rem"}}>⇧</div><strong style={{fontSize:".9rem"}}>Import {activeImport}</strong><p style={{fontSize:".78rem",color:"var(--paper-dim)",margin:".5rem 0 1rem"}}>Demo mode uses a bundled sample dataset instead of uploading a file.</p><button className="btn-primary btn-sm" onClick={importSample}>Load sample dataset →</button></div></Panel>}

        {page === "optimizer" && role === "hod" && <><Panel title="Workload optimizer · Proposal LB-024"><p style={{fontSize:".84rem",color:"var(--paper-dim)"}}>A minimum-disruption sample proposal that respects faculty capacity and qualification constraints.</p><div className="stat-grid" style={{marginTop:"1rem"}}><div className="stat-card"><span className="lbl">Changes proposed</span><span className="val">2</span></div><div className="stat-card"><span className="lbl">Hours reassigned</span><span className="val">2h</span></div><div className="stat-card"><span className="lbl">Faculty affected</span><span className="val">2</span></div><div className="stat-card"><span className="lbl">New overloads</span><span className="val" style={{color:"var(--teal)"}}>0</span></div></div><table><thead><tr><th>Faculty</th><th>Current</th><th>Proposed</th><th>Impact</th></tr></thead><tbody><tr><td>Dr. Ananya Rao</td><td>18h</td><td>16h</td><td>Back within limit</td></tr><tr><td>Dr. Meera Das</td><td>12h</td><td>14h</td><td>Uses available capacity</td></tr></tbody></table>{!previewed&&!approved&&<button className="btn-primary btn-sm" style={{marginTop:"1rem"}} onClick={()=>{setPreviewed(true);toast("Comparison preview generated locally.");}}>Run sample optimization →</button>}{previewed&&!approved&&<div style={{display:"flex",gap:".6rem",marginTop:"1rem",flexWrap:"wrap"}}><button className="btn-primary btn-sm" onClick={()=>{setApproved(true);toast("Sample plan approved. Workload figures updated.");}}>Approve plan</button><button className="btn-ghost btn-sm" onClick={()=>setPreviewed(false)}>Discard proposal</button></div>}{approved&&<p style={{color:"var(--teal)",fontSize:".85rem",marginTop:"1rem"}}>✓ Approved locally. Dashboard workload values now reflect the sample balanced plan.</p>}</Panel><Panel title="Plan comparison"><p style={{fontSize:".84rem",color:"var(--paper-dim)"}}>Baseline vs proposed allocation. The full optimizer also reports qualification conflicts, schedule conflicts and objective score.</p><table><thead><tr><th>Metric</th><th>Current plan</th><th>Proposed plan</th></tr></thead><tbody><tr><td>Faculty over limit</td><td>1</td><td>0</td></tr><tr><td>Assignments changed</td><td>—</td><td>2</td></tr><tr><td>New conflicts</td><td>0</td><td>0</td></tr></tbody></table></Panel></>}

        {page === "requests" && role === "hod" && <><Panel title={"Pending requests ("+pending+")"}>{requests.filter(r=>r.status==="Pending").length===0?<p style={{fontSize:".84rem",color:"var(--paper-dim)"}}>Nothing pending review.</p>:requests.filter(r=>r.status==="Pending").map(r=><div key={r.id} style={{borderBottom:"1px solid var(--line)",padding:"1rem 0"}}><div style={{display:"flex",justifyContent:"space-between",gap:"1rem",flexWrap:"wrap"}}><strong>{r.name} · {r.type}</strong><span className="pill hold">{r.status}</span></div><p style={{fontSize:".78rem",color:"var(--paper-dim)",margin:".4rem 0"}}>{r.date} · {r.detail}</p><div style={{display:"flex",gap:".5rem"}}><button className="btn-primary btn-sm" onClick={()=>setRequests(items=>items.map(x=>x.id===r.id?{...x,status:"Approved"}:x))}>Approve</button><button className="btn-ghost btn-sm" onClick={()=>setRequests(items=>items.map(x=>x.id===r.id?{...x,status:"Rejected"}:x))}>Reject</button></div></div>)}</Panel><Panel title="Request history"><table><thead><tr><th>Faculty</th><th>Type</th><th>Date</th><th>Status</th></tr></thead><tbody>{requests.map(r=><tr key={r.id}><td>{r.name}</td><td>{r.type}</td><td>{r.date}</td><td><span className={"pill "+(r.status==="Pending"?"hold":r.status==="Approved"?"teal":"flag")}>{r.status}</span></td></tr>)}</tbody></table></Panel></>}
        {page === "requests" && role === "faculty" && <><Panel title="Submit a request"><form onSubmit={submitRequest} style={{maxWidth:"620px"}}><Field label="Request type"><select value={requestForm.type} onChange={e=>setRequestForm({...requestForm,type:e.target.value})}><option>Leave</option><option>Duty swap</option><option>Workload review</option><option>Schedule conflict</option></select></Field><Field label="Date"><input required type="date" value={requestForm.date} onChange={e=>setRequestForm({...requestForm,date:e.target.value})}/></Field><Field label="Details"><textarea required rows={3} value={requestForm.detail} onChange={e=>setRequestForm({...requestForm,detail:e.target.value})} placeholder="Explain your request…"/></Field><button className="btn-primary btn-sm" type="submit">Submit request →</button></form></Panel><Panel title="My recent requests"><table><thead><tr><th>Type</th><th>Date</th><th>Details</th><th>Status</th></tr></thead><tbody>{requests.filter(r=>r.name==="Dr. Ananya Rao").map(r=><tr key={r.id}><td>{r.type}</td><td>{r.date}</td><td>{r.detail}</td><td>{r.status}</td></tr>)}</tbody></table></Panel></>}
        {page === "requests" && role === "coordinator" && <Panel title="Section notices"><p style={{fontSize:".84rem",color:"var(--paper-dim)"}}>Two notices are available for III CSE-AI A.</p><div style={{padding:"1rem 0",borderBottom:"1px solid var(--line)"}}><strong>Revised timetable published</strong><p style={{fontSize:".78rem",color:"var(--paper-dim)",marginTop:".3rem"}}>Plan version 4 · 14 December 2026</p></div><div style={{padding:"1rem 0"}}><strong>Project review schedule</strong><p style={{fontSize:".78rem",color:"var(--paper-dim)",marginTop:".3rem"}}>Friday · AI Lab 1</p></div></Panel>}

        {page === "copilot" && <Panel title="AI Copilot · Teaching preparation"><p style={{fontSize:".84rem",color:"var(--paper-dim)",marginBottom:"1rem"}}>Explore the teaching-assistant interface. In this free demo, output is a local illustrative template, not a live AI response.</p><Field label="What would you like to prepare?"><select value={copilotType} onChange={e=>setCopilotType(e.target.value)}><option>Lesson plan</option><option>Quiz questions</option><option>Assignment brief</option><option>Presentation outline</option></select></Field><Field label="Topic"><input value={copilotTopic} onChange={e=>setCopilotTopic(e.target.value)}/></Field><button className="btn-primary btn-sm" onClick={()=>setCopilotOutput(copilotType+" · "+copilotTopic+"\n\n1. Learning objectives\n- Explain the core concepts and terminology.\n- Apply the topic to a worked example.\n- Evaluate a solution and discuss its complexity.\n\n2. Suggested structure\n- Introduction and prerequisites (10 min)\n- Guided explanation with examples (20 min)\n- Student activity and discussion (15 min)\n- Recap and formative assessment (5 min)\n\n3. Assessment\nAsk students to solve one representative problem and justify their approach.\n\nDemo template only — no AI service was called.")}>Generate sample →</button>{copilotOutput&&<pre style={{whiteSpace:"pre-wrap",fontFamily:"var(--font-body)",fontSize:".85rem",lineHeight:1.7,padding:"1rem",background:"var(--ink-2)",border:"1px solid var(--line)",borderRadius:"4px",marginTop:"1rem"}}>{copilotOutput}</pre>}</Panel>}

        {page === "settings" && <><Panel title="Profile"><Field label="Display name"><input value={profileName} onChange={e=>setProfileName(e.target.value)}/></Field><Field label="Role"><input disabled value={roleName}/></Field><button className="btn-ghost btn-sm" onClick={()=>toast("Profile name updated in local demo state.")}>Save profile</button></Panel><Panel title="Department"><Field label="Department"><input disabled value="Computer Science & Engineering — AI"/></Field><Field label="Academic year"><input disabled value="2026–27"/></Field><p style={{fontSize:".75rem",color:"var(--paper-dim)"}}>In the live app, department access and account preferences are managed securely by the signed-in HOD.</p></Panel></>}
        <p style={{fontSize:".68rem",color:"var(--paper-dim)",marginTop:"2rem",borderTop:"1px solid var(--line)",paddingTop:"1rem"}}>DEMO MODE · All changes are held in client-side state and disappear when you refresh. No authentication, Supabase access, uploads or external AI calls are used.</p>
      </main>
    </div>
    {notice&&<div role="status" style={{position:"fixed",right:"1.2rem",bottom:"1.2rem",zIndex:60,background:"var(--paper)",color:"var(--ink)",padding:"1rem 1.2rem",borderRadius:"5px",boxShadow:"0 10px 30px #0005",fontSize:".82rem"}}>{notice}</div>}
  </>;
}
