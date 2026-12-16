# frozen_string_literal: true

require "open3"
require "rbconfig"

# spec_helper loads sidekiq/testing, which brings in sidekiq/api and so hides
# a missing require. Load the gem alone, in a fresh process, the way an app
# that mounts SideBro::Web does.
RSpec.describe "Loading side_bro on its own" do
  it "defines the Sidekiq API classes the dashboard uses" do
    script = <<~RUBY
      require "side_bro"
      %w[Stats Queue ProcessSet RetrySet DeadSet ScheduledSet Workers].each do |name|
        Sidekiq.const_get(name)
      end
      print "ok"
    RUBY
    out, err, status = Open3.capture3(RbConfig.ruby, "-I", File.expand_path("../../lib", __dir__), "-e", script)

    expect(status).to be_success, err
    expect(out).to eq("ok")
  end
end
