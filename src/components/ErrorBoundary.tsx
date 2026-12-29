import { Component, type ReactNode } from 'react'

/**
 * Contains a failure to the part of the page that failed. Without a boundary
 * React unmounts the whole app, so one lazy chunk that does not download (a
 * dropped connection, or a tab left open across a deploy) blanks the site.
 *
 * Pass `fallback={null}` for decoration that can simply be absent. Change
 * `resetKey` (the pathname, for routes) to try rendering the children again.
 */
type Props = { children: ReactNode; fallback: ReactNode; resetKey?: string }
type State = { failed: boolean }

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  componentDidUpdate(prev: Props) {
    if (this.state.failed && prev.resetKey !== this.props.resetKey) this.setState({ failed: false })
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}
