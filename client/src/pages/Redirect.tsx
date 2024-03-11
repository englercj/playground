import { h, Component, ComponentChild } from 'preact';
import { route } from 'preact-router';

interface IProps
{
    to: string;
}

export class Redirect extends Component<IProps, {}>
{
    componentWillMount()
    {
        // This set timeout works around an issue with the router where we may mount
        // before routes are ready and redirect too early.
        // See: https://github.com/preactjs/preact-router/issues/291
        // See: https://github.com/preactjs/preact-router/issues/302
        setTimeout(() => this.redirect(), 100);
    }

    redirect()
    {
        route(this.props.to, true);
    }

    render(): ComponentChild
    {
        return null;
    }
}
