import { useState } from "react";
import { Mail, GraduationCap } from "lucide-react";
import Nav from "../components/Nav";
import { Reveal, Stagger, StaggerItem, PageTransition } from "../components/motion";

/**
 * Team page — members, photos, e-mail, affiliation.
 *
 * To change a photo, drop a file with the name below into frontend/public/team/
 * (no code change needed). If the file is missing the card shows initials.
 * A field left empty ("") is simply not shown.
 */
const AFFILIATION =
  "Department of Computer Science and Engineering, Amrita School of Computing, Amrita Vishwa Vidyapeetham, Coimbatore, Tamil Nadu, India";

const MEMBERS = [
  {
    name: "P. M. Radha Krishna",
    roll: "CB.SC.U4CSE23134",
    email: "pradhakrishna594@gmail.com",
    photo: "team/radha.jpg",
    role: "BiLSTM vs 1D CNN comparison, feature ablation, FastAPI + React application",
  },
  {
    name: "Vasudev Kishor",
    roll: "CB.SC.U4CSE23151",
    email: "vasudevkishor@gmail.com",
    photo: "team/vasudev.png",
    role: "Transformer model for sign recognition",
  },
];

const FACULTY = {
  name: "T. Senthil Kumar",
  roll: "",
  email: "",
  photo: "",
  role: "Course faculty, 23CSE461 Neural Networks and Deep Learning",
};

function initials(name) {
  return name.split(/\s+/).filter(Boolean).map((p) => p[0]).slice(-2).join("").toUpperCase();
}

function Avatar({ person }) {
  const [broken, setBroken] = useState(!person.photo);
  if (broken) {
    return (
      <div
        className="w-28 h-28 rounded-full border border-copper/40 bg-cream/[0.04] flex items-center justify-center font-display text-3xl text-copper"
        aria-hidden="true"
      >
        {initials(person.name)}
      </div>
    );
  }
  return (
    <img
      src={`${process.env.PUBLIC_URL || ""}/${person.photo}`}
      alt={`Photo of ${person.name}`}
      onError={() => setBroken(true)}
      className="w-28 h-28 rounded-full object-cover border border-cream/15"
    />
  );
}

function Card({ person, testId }) {
  return (
    <div className="glass-card rounded-sm p-6 h-full flex flex-col items-center text-center" data-testid={testId}>
      <Avatar person={person} />
      <div className="font-display text-2xl mt-5">{person.name}</div>
      {person.roll && <div className="micro-caps mt-1">{person.roll}</div>}
      <div className="text-sm text-cream/55 mt-3 leading-relaxed">{person.role}</div>
      {person.email && (
        <a
          href={`mailto:${person.email}`}
          className="mt-4 inline-flex items-center gap-2 text-sm text-copper hover:text-cream focus-ring rounded-sm"
        >
          <Mail className="w-4 h-4" strokeWidth={1.5} /> {person.email}
        </a>
      )}
    </div>
  );
}

export default function Team() {
  return (
    <div className="min-h-screen bg-ink text-cream" data-testid="team-page">
      <Nav />
      <PageTransition>
        <main className="pt-28 pb-16 px-6 md:px-12 lg:px-24 max-w-[1000px] mx-auto">
          <Reveal>
            <div className="micro-caps mb-3">Team</div>
            <h1 className="font-display text-4xl md:text-6xl tracking-tight leading-[1.05] mb-4">
              The people behind <span className="italic text-copper">Silent Voice</span>
            </h1>
            <p className="text-cream/60 max-w-2xl mb-12">{AFFILIATION}</p>
          </Reveal>

          <Stagger className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-12" gap={0.08}>
            {MEMBERS.map((m) => (
              <StaggerItem key={m.name}>
                <Card person={m} testId={`team-member-${m.name.split(" ").pop().toLowerCase()}`} />
              </StaggerItem>
            ))}
          </Stagger>

          <Reveal>
            <div className="micro-caps mb-4 flex items-center gap-2">
              <GraduationCap className="w-4 h-4" strokeWidth={1.5} /> Faculty
            </div>
            <div className="max-w-sm">
              <Card person={FACULTY} testId="team-faculty" />
            </div>
          </Reveal>
        </main>
      </PageTransition>
    </div>
  );
}
