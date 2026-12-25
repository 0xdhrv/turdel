// What a shell has to know to finish a turdel command when Tab is pressed.
import { stations } from "./radio.ts";

export const shells = ["zsh", "bash", "fish"] as const;
export type Shell = (typeof shells)[number];

const commands = ["play", "radio", "render", "link", "list", "import", "backup", "osc", "completion"].join(" ");
const names = stations.join(" ");

const scripts: Record<Shell, string> = {
  zsh: `_turdel() {
  if (( CURRENT == 3 )) && [[ $words[2] == radio ]]; then
    compadd -- ${names}
  elif (( CURRENT == 3 )) && [[ $words[2] == completion ]]; then
    compadd -- ${shells.join(" ")}
  else
    (( CURRENT == 2 )) && compadd -- ${commands}
    _files
  fi
}
(( $+functions[compdef] )) || { autoload -Uz compinit && compinit }
compdef _turdel turdel
`,
  bash: `_turdel() {
  local words=""
  if (( COMP_CWORD == 1 )); then
    words="${commands}"
  elif (( COMP_CWORD == 2 )) && [[ \${COMP_WORDS[1]} == radio ]]; then
    words="${names}"
  elif (( COMP_CWORD == 2 )) && [[ \${COMP_WORDS[1]} == completion ]]; then
    words="${shells.join(" ")}"
  fi
  COMPREPLY=($(compgen -W "$words" -- "\${COMP_WORDS[COMP_CWORD]}"))
}
complete -o default -F _turdel turdel
`,
  fish: `complete -c turdel -n __fish_use_subcommand -a "${commands}"
complete -c turdel -n "__fish_seen_subcommand_from radio" -f -a "${names}"
complete -c turdel -n "__fish_seen_subcommand_from completion" -f -a "${shells.join(" ")}"
`,
};

export const completionScript = (shell: string): string | undefined => scripts[shells.find((each) => each === shell)!];
