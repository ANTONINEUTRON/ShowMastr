import { spare } from "./knit.ts";
import { QUESTIONS, type Kind, type Plan, type Question, type RoundPlan, type Secret } from "./game.ts";

/** What Chip plays from when the AI is away, so a show never stops halfway. */
export const OPENING = "Welcome to The Ugly Sweater Show, where friendships end and knitwear begins! I'm Chip Tinsel. Two players, one winner, zero taste. Let's play!";
const TITLES: Record<Kind, string[]> = {
  quiz: ["Jingle or Bungle", "Know It Or Knit It", "The Fruitcake Finals"],
  badly: ["Lost in Translation", "What On Earth, Darling", "Badly Wrapped"],
  dare: ["Show Me Something", "Lights, Camera, Oh Dear", "The Tinsel Trials"],
};
const INTROS: Record<Kind, string> = { quiz: "Fingers on buttons!", badly: "Time to explain things terribly.", dare: "Up you get! This one's on camera." };
const q = (question: string, right: string, wrong: string[], aside: string): Question => { const correct = question.length % 4; const options = [...wrong]; options.splice(correct, 0, right); return { question, options, correct, aside }; };
const QUIZ = [
  q("How many legs does a spider have?", "Eight", ["Six", "Ten", "Twelve"], "That's a lot of socks for Christmas."),
  q("Which planet is known as the Red Planet?", "Mars", ["Venus", "Jupiter", "Saturn"], "Red, dusty and no parking. Like my dressing room."),
  q("What do bees make?", "Honey", ["Milk", "Silk", "Butter"], "And they never ask for an agent."),
  q("Which ocean is the largest?", "The Pacific", ["The Atlantic", "The Indian", "The Arctic"], "Biggest thing on earth after my hair."),
  q("How many sides does a hexagon have?", "Six", ["Five", "Seven", "Eight"], "I dated a hexagon once. So many sides to her."),
  q("What is frozen water called?", "Ice", ["Steam", "Fog", "Dew"], "I'm giving these away! Unlike the prizes."),
  q("Which animal is the tallest in the world?", "The giraffe", ["The elephant", "The camel", "The ostrich"], "Imagine knitting that polo neck."),
  q("What is the capital of France?", "Paris", ["Lyon", "Nice", "Rome"], "I was nearly famous there."),
  q("How many minutes are in two hours?", "120", ["100", "90", "150"], "That's how long my hair takes."),
];
const SECRETS: Secret[] = [
  { thing: "Umbrella", banned: ["rain", "wet", "handle"], badly: "It's a tiny roof on a stick that you leave on the bus." },
  { thing: "Toaster", banned: ["bread", "toast", "hot"], badly: "You give it something soft, it gets angry, and it throws it back at you darker." },
  { thing: "Penguin", banned: ["bird", "ice", "swim"], badly: "A small waiter who falls over a lot and smells of fish." },
  { thing: "Alarm clock", banned: ["wake", "morning", "time"], badly: "You paid money for this, and every day you hit it." },
  { thing: "Snowman", banned: ["snow", "carrot", "cold"], badly: "A round man with no job who slowly becomes a puddle." },
  { thing: "Zebra", banned: ["horse", "stripes", "black"], badly: "It never took off its pyjamas and now it's outside." },
  { thing: "Football", banned: ["ball", "kick", "goal"], badly: "Twenty-two adults want it, and as soon as they get it they give it away." },
  { thing: "Elevator", banned: ["up", "floor", "stairs"], badly: "A small room where strangers stare at a door together." },
];
const TASKS = [
  "Show me the ugliest thing within reach. Hold it up like it won an award!",
  "Turn whatever's near you into a hat. Fashion is waiting!",
  "Freeze like you've just seen the price of butter. Hold it for the camera!",
  "Pose as a statue of yourself, a hundred years from now.",
  "Sell me the nearest object. Hold it up and give me your best shop-window smile!",
  "Show me your best impression of a Christmas tree. Decorations count!",
];
const mixed = <T>(list: T[]) => list.map((one) => [Math.random(), one] as const).sort(([a], [b]) => a - b).map(([, one]) => one);

export function understudyRound(kind: Kind, place: number, deck = deal()): RoundPlan {
  return {
    kind, title: TITLES[kind][place % 3]!, intro: `Round ${place + 1}! ${INTROS[kind]}`, pattern: spare(place),
    questions: kind === "quiz" ? Array.from({ length: QUESTIONS }, () => deck.quiz.pop() ?? QUIZ[0]!) : [],
    secrets: kind === "badly" ? [deck.secrets.pop() ?? SECRETS[0]!, deck.secrets.pop() ?? SECRETS[1]!] : [],
    task: kind === "dare" ? deck.tasks.pop() ?? TASKS[0]! : "",
  };
}
/** Cards are taken from the end. A second pack is underneath, for the longest shows. */
export const deal = () => ({ quiz: [...mixed(QUIZ), ...mixed(QUIZ)], secrets: [...mixed(SECRETS), ...mixed(SECRETS)], tasks: mixed(TASKS) });
export function understudyPlan(kinds: Kind[]): Plan { const deck = deal(); return { opening: OPENING, rounds: kinds.map((kind, place) => understudyRound(kind, place, deck)) }; }
