export interface LanguageDef {
  id: string;
  name: string;
  extension: string;
  boilerplate: string;
}

export const SUPPORTED_LANGUAGES: LanguageDef[] = [
  {
    id: 'python',
    name: 'Python 3',
    extension: 'py',
    boilerplate: `def solution():\n    # Write your solution here\n    print("Hello, EduOrbit!")\n\nif __name__ == "__main__":\n    solution()\n`,
  },
  {
    id: 'javascript',
    name: 'JavaScript (Node.js)',
    extension: 'js',
    boilerplate: `function solution() {\n    // Write your solution here\n    console.log("Hello, EduOrbit!");\n}\n\nsolution();\n`,
  },
  {
    id: 'typescript',
    name: 'TypeScript',
    extension: 'ts',
    boilerplate: `function solution(): void {\n    // Write your solution here\n    console.log("Hello, TypeScript!");\n}\n\nsolution();\n`,
  },
  {
    id: 'c',
    name: 'C (C11)',
    extension: 'c',
    boilerplate: `#include <stdio.h>\n\nint main() {\n    // Write your solution here\n    printf("Hello, C!\\n");\n    return 0;\n}\n`,
  },
  {
    id: 'cpp',
    name: 'C++ (C++20)',
    extension: 'cpp',
    boilerplate: `#include <iostream>\nusing namespace std;\n\nint main() {\n    // Write your solution here\n    cout << "Hello, C++!" << endl;\n    return 0;\n}\n`,
  },
  {
    id: 'java',
    name: 'Java (OpenJDK 17)',
    extension: 'java',
    boilerplate: `import java.util.Scanner;\n\npublic class Main {\n    public static void main(String[] args) {\n        // Write your solution here\n        System.out.println("Hello, Java!");\n    }\n}\n`,
  },
  {
    id: 'sql',
    name: 'SQL (PostgreSQL)',
    extension: 'sql',
    boilerplate: `-- Write your SQL queries here\nSELECT * FROM courses;\n`,
  },
  {
    id: 'html',
    name: 'HTML / CSS / JS',
    extension: 'html',
    boilerplate: `<!DOCTYPE html>\n<html>\n<head>\n  <title>Solution</title>\n</head>\n<body>\n  <h1>Hello, EduOrbit!</h1>\n</body>\n</html>\n`,
  },
  {
    id: 'go',
    name: 'Go',
    extension: 'go',
    boilerplate: `package main\n\nimport "fmt"\n\nfunc main() {\n    fmt.Println("Hello, Go!")\n}\n`,
  },
  {
    id: 'rust',
    name: 'Rust',
    extension: 'rs',
    boilerplate: `fn main() {\n    println!("Hello, Rust!");\n}\n`,
  },
];

export function getLanguage(id?: string | null): LanguageDef {
  const norm = (id || 'python').toLowerCase();
  return SUPPORTED_LANGUAGES.find((l) => l.id === norm) ?? SUPPORTED_LANGUAGES[0];
}

