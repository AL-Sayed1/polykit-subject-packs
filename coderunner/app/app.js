// CodeRunner: programming questions in the Study Hub, checked on this computer.
PolyKitAddons.register('coderunner', async (api) => {
  const Model = window.CodeRunnerModel;
  const Question = window.CodeRunnerUi;
  const Editor = window.CodeRunnerCardEditor;
  const Languages = window.CodeRunnerLanguages;

  // The page runs nothing itself: every one of these asks the main module.
  window.CodeRunnerBridge = {
    detect: (opts) => api.invoke('detect', opts),
    run: (payload) => api.invoke('run', payload),
    acknowledge: () => api.invoke('acknowledge'),
    getToolchains: () => api.invoke('getToolchains'),
    saveToolchains: (list) => api.invoke('saveToolchains', list),
    install: (payload) => api.invoke('install', payload),
    openDocs: (url) => api.invoke('openDocs', url),
  };

  const code = (title, text) => ({ kind: 'code', title, text: String(text) });

  /** What a printed deck says: the examples and room to write; the model solution goes in the answer key. */
  function print(card) {
    const view = Model.view(card);
    const examples = view.testCases.filter((t) => !t.hidden && t.useAsExample);
    return {
      blocks: [
        { kind: 'note', text: `Write your answer in ${Languages.languageLabel(view.language)}.` },
        ...examples.map((t, i) => code(`Example ${i + 1}`, [t.code, t.stdin && `Input:\n${t.stdin}`, `Expected output:\n${t.expected}`].filter(Boolean).join('\n'))),
        ...(view.answerPreload ? [code('Starting code', view.answerPreload)] : []),
        { kind: 'lines', count: 10 },
      ],
      answer: [view.sampleAnswer ? code('Model solution', view.sampleAnswer) : { kind: 'note', text: view.answerText || 'No model solution saved.' }],
    };
  }

  api.study.registerQuestionType({ name: 'code', label: 'CodeRunner', render: Question.render,
    isAnswered: (card, answer) => String(answer ?? '').trim().length > 0,
    // Exam Mode: the person runs the tests while answering, then marks it in the results.
    grade: (card, answer, selfGrade) => ({
      kind: selfGrade === undefined ? 'ungraded' : selfGrade ? 'correct' : 'wrong',
      userText: String(answer ?? '').trim() ? String(answer) : 'No code entered',
      correctText: card.answerText || 'Compare with the tests',
    }),
    editor: { populate: Editor.populate, render: Editor.render, collect: Editor.collect },
    print,
  });

  const card = api.settings.addSection({ title: 'CodeRunner', html: window.CodeRunnerSettings.html, section: 'study' });
  window.CodeRunnerSettings.init(card, () => api.settings.reveal(card));

  api.help.addPages([{
    id: 'coderunner',
    group: 'study',
    title: 'CodeRunner',
    icon: 'shapes',
    summary: 'Programming questions that are checked by running your code on this computer.',
    sections: [
      { id: 'answer', title: 'Answer a question', blocks: [
        ['p', 'Write your program, then use {ui:Run examples} to try the sample tests and {ui:Check} to run them all. {ui:Reset} starts over and {ui:Show answer} shows the sample solution. In Exam Mode you mark the answer yourself on the results page.'],
        ['warn', 'Your code runs on this computer with your own account\'s permissions, in a temporary folder with a time limit, but with no sandbox. The first time, PolyKit asks **Run code on this computer?** and runs nothing until you click {ui:I understand, run it}. Only run code you trust.'],
      ] },
      { id: 'write', title: 'Write a question', blocks: [
        ['p', 'In a deck, add a card and pick **CodeRunner**. Choose the language, whether the student writes a function or a whole program, and add test cases. A function is followed by each test\'s code; a program reads each test\'s standard input.'],
        ['p', 'Quizzes pulled from Moodle keep their CodeRunner questions, with the tests Moodle shows in the review. Hidden tests are never shown by Moodle, so they are not imported.'],
      ] },
      { id: 'compilers', title: 'Compilers', blocks: [
        ['p', 'PolyKit uses the compilers and interpreters on your computer. If one is missing, the question offers to install it. {ui:Settings → Study → CodeRunner} lists what was found and lets you add your own.'],
      ] },
    ],
  }]);
});
